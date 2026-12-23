import {
  checkAttachments,
  MAX_ATTACHMENTS,
  MAX_TOTAL_BYTES,
  type AttachmentKind,
} from "#src/assistant/check-attachments.ts";

/** A file in the prompt field, ready to send. */
export interface DraftAttachment {
  id: string;
  name: string;
  kind: AttachmentKind;
  blob: Blob;
  /** For an image: the file as the user gave it, to encode again at a smaller size. */
  source?: File;
  /** For an image that was encoded smaller: its size as a part of the full size. */
  shrink?: number;
}

/** Why a file did not go into the field. */
export type AttachFailure =
  "too_many" | "too_large" | "unsupported" | "unreadable";

const JPEG_QUALITY = 0.85;
/** The largest canvas of iOS Safari; a larger one comes out blank. */
const MAX_CANVAS_PIXELS = 16_777_216;
const SHRINK_ATTEMPTS = 4;

/**
 * Re-encodes the image as a JPEG at its own pixel size, times `shrink`, and
 * at most `MAX_CANVAS_PIXELS`. The canvas bakes in the orientation, turns
 * formats such as HEIC into JPEG, and drops metadata such as the location.
 * JPEG has no transparency, so the image is drawn on a white background, as a
 * screenshot shows it.
 */
async function encodeImage(file: File, shrink = 1): Promise<Blob> {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  try {
    const scale =
      Math.min(
        1,
        Math.sqrt(MAX_CANVAS_PIXELS / (bitmap.width * bitmap.height)),
      ) * shrink;
    const width = Math.max(1, Math.floor(bitmap.width * scale));
    const height = Math.max(1, Math.floor(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No 2D canvas.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("The image could not be encoded."));
        },
        "image/jpeg",
        JPEG_QUALITY,
      );
    });
  } finally {
    bitmap.close();
  }
}

function isPdf(file: File): boolean {
  return (
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
  );
}

/** A file that the user picked or pasted, ready for the field, or why it cannot go in. */
async function draftOf(file: File): Promise<DraftAttachment | AttachFailure> {
  const id = crypto.randomUUID();
  if (isPdf(file)) {
    return { id, name: file.name || "Document.pdf", kind: "pdf", blob: file };
  }
  if (!file.type.startsWith("image/")) return "unsupported";
  try {
    return {
      id,
      name: file.name || "Image",
      kind: "image",
      blob: await encodeImage(file),
      source: file,
    };
  } catch {
    return "unreadable";
  }
}

/** A long pasted text as a file for the field. */
function pastedDraft(text: string, name: string): DraftAttachment {
  return {
    id: crypto.randomUUID(),
    name,
    kind: "text",
    blob: new Blob([text], { type: "text/plain;charset=utf-8" }),
  };
}

/** Encodes an image draft again, smaller each time, until it is at most `bytes`. Null when a few tries do not get there. */
async function shrunk(
  image: DraftAttachment,
  bytes: number,
): Promise<DraftAttachment | null> {
  let current = image;
  for (
    let attempt = 0;
    current.blob.size > bytes && attempt < SHRINK_ATTEMPTS;
    attempt += 1
  ) {
    if (!image.source) return null;
    const shrink =
      (current.shrink ?? 1) * Math.sqrt(bytes / current.blob.size) * 0.9;
    current = {
      ...image,
      blob: await encodeImage(image.source, shrink),
      shrink,
    };
  }
  return current.blob.size > bytes ? null : current;
}

/**
 * The drafts as they go together in one message, or why they cannot. When
 * they are over `MAX_TOTAL_BYTES` together, the images give way: the largest
 * are encoded again at a smaller size, down to an equal part of the room that
 * the other files leave.
 */
async function fitDrafts(
  drafts: readonly DraftAttachment[],
): Promise<DraftAttachment[] | AttachFailure> {
  if (drafts.length > MAX_ATTACHMENTS) return "too_many";
  const others = drafts.filter((draft) => draft.kind !== "image");
  const denial = checkAttachments(
    others.map((draft) => ({ kind: draft.kind, size: draft.blob.size })),
  );
  if (denial !== null) return "too_large";
  const images = drafts
    .filter((draft) => draft.kind === "image")
    .toSorted((one, other) => one.blob.size - other.blob.size);
  let room =
    MAX_TOTAL_BYTES - others.reduce((sum, draft) => sum + draft.blob.size, 0);
  const fitted = new Map<string, DraftAttachment>();
  try {
    for (const [index, image] of images.entries()) {
      const part = Math.floor(room / (images.length - index));
      const fit = await shrunk(image, part);
      if (!fit) return "too_large";
      fitted.set(image.id, fit);
      room -= fit.blob.size;
    }
  } catch {
    return "unreadable";
  }
  return drafts.map((draft) => fitted.get(draft.id) ?? draft);
}

/** The files in the prompt field before they are sent. */
export const draftAttachments = { draftOf, pastedDraft, fitDrafts };
