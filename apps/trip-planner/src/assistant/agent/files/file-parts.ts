import { PDFDocument } from "@cantoo/pdf-lib";
import "server-only";
import sharp, { type Sharp } from "sharp";
import { z } from "zod";
import {
  capChars,
  MAX_NAME_CHARS,
  type AttachmentFileInfo,
  type AttachmentKind,
} from "#src/assistant/check-attachments.ts";
import type { FileBytes } from "#src/assistant/store/files.ts";
import { ToolDenied } from "../agent-tool.ts";
import { fileLimits } from "./file-limits.ts";

/**
 * The largest image that the model sees as it is. The API scales a larger
 * one down, and it refuses one that is over these limits when a request
 * has many images, so the server scales every image to fit.
 */
const MAX_IMAGE_EDGE = 2576;
const MAX_IMAGE_TOKENS = 4784;
const IMAGE_PATCH = 28;
const JPEG_QUALITY = 90;

interface Size {
  width: number;
  height: number;
}

/** The size at which the model sees an image of this size: the same, or smaller with the same shape. */
function seenSize({ width, height }: Size): Size {
  const tokens = (scale: number) =>
    Math.ceil((width * scale) / IMAGE_PATCH) *
    Math.ceil((height * scale) / IMAGE_PATCH);
  let scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(width, height));
  if (tokens(scale) > MAX_IMAGE_TOKENS) {
    scale = Math.sqrt(
      (MAX_IMAGE_TOKENS * IMAGE_PATCH * IMAGE_PATCH) / (width * height),
    );
    while (tokens(scale) > MAX_IMAGE_TOKENS) scale *= 0.99;
  }
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
}

async function jpeg(image: Sharp): Promise<FileBytes> {
  const data = await image
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: JPEG_QUALITY })
    .toBuffer();
  return { mediaType: "image/jpeg", data: new Uint8Array(data) };
}

function decodeText(data: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: true }).decode(data);
}

/** What the server finds in a file when it arrives. */
export interface OpenedFile {
  facts: Pick<AttachmentFileInfo, "pages" | "chars" | "width" | "height">;
  /** What the message shows of the file when that is not the whole file: a smaller copy of a large image, or the start of a long text. */
  shown: FileBytes | null;
  /** Whether the message holds the file or a part of it. */
  inMessage: boolean;
}

/** Opens a file to see what it holds. Null when it cannot be opened, such as a PDF with a password or a broken image. */
async function open(file: {
  kind: AttachmentKind;
  data: Uint8Array;
}): Promise<OpenedFile | null> {
  try {
    if (file.kind === "text") {
      const text = decodeText(file.data);
      return {
        facts: { chars: text.length },
        shown:
          text.length > fileLimits.inlineTextChars
            ? {
                mediaType: "text/plain",
                data: new TextEncoder().encode(
                  capChars(text, fileLimits.previewChars),
                ),
              }
            : null,
        inMessage: true,
      };
    }
    if (file.kind === "pdf") {
      const pdf = await PDFDocument.load(file.data, { updateMetadata: false });
      const pages = pdf.getPageCount();
      if (pages === 0) return null;
      return {
        facts: { pages },
        shown: null,
        inMessage: pages <= fileLimits.inlinePdfPages,
      };
    }
    const metadata = await sharp(file.data).metadata();
    const size = metadata.autoOrient;
    const seen = seenSize(size);
    const isAsSeen =
      seen.width === size.width && (metadata.orientation ?? 1) === 1;
    return {
      facts: size,
      shown: isAsSeen
        ? null
        : await jpeg(
            sharp(file.data)
              .autoOrient()
              .resize(seen.width, seen.height, { fit: "fill" }),
          ),
      inMessage: true,
    };
  } catch {
    return null;
  }
}

/** What `read_file` takes: the file, and which part of it. */
export const readInput = z.strictObject({
  name: z
    .string()
    .min(1)
    .max(MAX_NAME_CHARS + 10)
    .describe("The name of the file, as the app's message gives it."),
  pages: z
    .string()
    .regex(/^\d{1,4}(-\d{1,4})?$/)
    .optional()
    .describe(
      `For a PDF: the pages to read, such as "3" or "11-30". At most ${String(fileLimits.maxReadPages)} pages in one call. Leave it out to read a PDF of up to ${String(fileLimits.maxReadPages)} pages whole.`,
    ),
  offset: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("For a text: the character to start at. Default 0."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(fileLimits.maxReadChars)
    .optional()
    .describe(
      `For a text: how many characters to read. Default ${String(fileLimits.maxReadChars)}, which is also the most.`,
    ),
  region: z
    .strictObject({
      left: z.number().int().min(0),
      top: z.number().int().min(0),
      width: z.number().int().min(1),
      height: z.number().int().min(1),
    })
    .optional()
    .describe(
      "For an image: the part to see, in pixels of the image at its full size, which the app's message gives. Leave it out to see the whole image.",
    ),
});

export type ReadInput = z.output<typeof readInput>;

/** A part of a file: a note on which part it is, and the part as text or as bytes. */
export type FilePart =
  | { note: string; text: string }
  | { note: string; file: FileBytes }
  /** The part is the whole file, which is stored. */
  | { note: string; whole: true };

function textPart(name: string, data: Uint8Array, input: ReadInput): FilePart {
  const text = decodeText(data);
  let from = Math.min(input.offset ?? 0, text.length);
  if (/[\uDC00-\uDFFF]/.test(text.charAt(from))) from += 1;
  const part = capChars(
    text.slice(from),
    input.limit ?? fileLimits.maxReadChars,
  );
  const to = from + part.length;
  return {
    note: `Characters ${String(from)} to ${String(to)} of the ${String(text.length)} of "${name}". ${to < text.length ? `Read on with offset ${String(to)}.` : "That is the end of the file."}`,
    text: part,
  };
}

async function pdfPart(
  name: string,
  data: Uint8Array,
  input: ReadInput,
): Promise<FilePart> {
  const source = await PDFDocument.load(data, { updateMetadata: false });
  const total = source.getPageCount();
  const [first, last = first] = (input.pages ?? `1-${String(total)}`)
    .split("-")
    .map(Number);
  if (first < 1 || first > total || last < first) {
    throw new ToolDenied(
      `"${name}" has ${String(total)} pages. Give pages within 1-${String(total)}.`,
    );
  }
  const end = Math.min(last, total);
  if (end - first + 1 > fileLimits.maxReadPages) {
    throw new ToolDenied(
      `"${name}" has ${String(total)} pages. One call reads at most ${String(fileLimits.maxReadPages)}: give pages, such as "${String(first)}-${String(first + fileLimits.maxReadPages - 1)}".`,
    );
  }
  const note = `Pages ${String(first)} to ${String(end)} of the ${String(total)} of "${name}".`;
  if (first === 1 && end === total) return { note, whole: true };
  const part = await PDFDocument.create({ updateMetadata: false });
  const pages = await part.copyPages(
    source,
    Array.from({ length: end - first + 1 }, (_, index) => first - 1 + index),
  );
  for (const page of pages) part.addPage(page);
  return {
    note,
    file: { mediaType: "application/pdf", data: await part.save() },
  };
}

async function imagePart(
  name: string,
  data: Uint8Array,
  region: NonNullable<ReadInput["region"]>,
): Promise<FilePart> {
  const metadata = await sharp(data).metadata();
  const size = metadata.autoOrient;
  if (region.left >= size.width || region.top >= size.height) {
    throw new ToolDenied(
      `"${name}" is ${String(size.width)}×${String(size.height)} px. Give a region inside it.`,
    );
  }
  const width = Math.min(region.width, size.width - region.left);
  const height = Math.min(region.height, size.height - region.top);
  const upright =
    (metadata.orientation ?? 1) === 1
      ? data
      : await sharp(data).autoOrient().toBuffer();
  const seen = seenSize({ width, height });
  const cut = sharp(upright).extract({
    left: region.left,
    top: region.top,
    width,
    height,
  });
  const isSharp = seen.width === width;
  return {
    note: `The part of "${name}" from (${String(region.left)}, ${String(region.top)}), ${String(width)}×${String(height)} px${isSharp ? ", at its full size" : `, made smaller to ${String(seen.width)}×${String(seen.height)} px: read a smaller part to see it sharper`}.`,
    file: await jpeg(
      isSharp ? cut : cut.resize(seen.width, seen.height, { fit: "fill" }),
    ),
  };
}

/**
 * A part of a stored file, from its bytes. An image with no region is the
 * whole file, as is a PDF read from its first page to its last.
 */
async function part(
  info: Pick<AttachmentFileInfo, "name" | "kind">,
  data: Uint8Array,
  input: ReadInput,
): Promise<FilePart> {
  if (info.kind === "text") return textPart(info.name, data, input);
  if (info.kind === "pdf") return pdfPart(info.name, data, input);
  if (!input.region) {
    return { note: `The whole image "${info.name}".`, whole: true };
  }
  return imagePart(info.name, data, input.region);
}

/** How the files of a conversation are opened and cut into the parts that the model reads. */
export const fileParts = { open, part };
