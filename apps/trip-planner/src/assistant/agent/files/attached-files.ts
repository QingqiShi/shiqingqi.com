import type { FilePart, ModelMessage, ToolResultPart } from "ai";
import "server-only";
import type { AttachmentKind } from "#src/assistant/check-attachments.ts";
import {
  files as storedFiles,
  type FileBytes,
} from "#src/assistant/store/files.ts";
import { asViewer } from "#src/trips/as-viewer.ts";
import type { TurnContext } from "../turn-context.ts";

/** A file of one message, as the server got it, with the kind that its bytes show. */
export interface AttachedFile {
  name: string;
  kind: AttachmentKind;
  mediaType:
    | "image/jpeg"
    | "image/png"
    | "image/gif"
    | "image/webp"
    | "application/pdf"
    | "text/plain";
  data: Uint8Array;
}

/** The name under which a part of a message names a row of `assistant_files`. */
const STORE = "trips";

type FileReference = Extract<FilePart["data"], { type: "reference" }>;

/** Names a stored file in a message. The message row holds this in place of the bytes; `filled` puts the bytes in before the message goes to the model. */
function reference(id: string): FileReference {
  return { type: "reference", reference: { [STORE]: id } };
}

/** The part of a user's message for a stored file. */
function part(id: string, file: { name: string; mediaType: string }): FilePart {
  return {
    type: "file",
    mediaType: file.mediaType,
    filename: file.name,
    data: reference(id),
  };
}

function storedId(data: unknown): string | null {
  if (typeof data !== "object" || data === null) return null;
  if (!("type" in data) || data.type !== "reference") return null;
  if (!("reference" in data)) return null;
  const { reference: named } = data;
  if (typeof named !== "object" || named === null) return null;
  const id: unknown = Reflect.get(named, STORE);
  return typeof id === "string" ? id : null;
}

/** Each file part of the history, in a user's message or in the result of a tool, as one list of things with `data`. */
function fileSlots(message: ModelMessage): { data: unknown }[] {
  if (typeof message.content === "string") return [];
  if (message.role === "user") {
    return message.content.filter((each) => each.type === "file");
  }
  if (message.role !== "tool") return [];
  return message.content.flatMap((each) =>
    each.type === "tool-result" && each.output.type === "content"
      ? each.output.value.flatMap((inner) =>
          "data" in inner && "mediaType" in inner ? [inner] : [],
        )
      : [],
  );
}

/** The ids of the stored files that the history names. */
function ids(history: readonly ModelMessage[]): string[] {
  return [
    ...new Set(
      history.flatMap((message) =>
        fileSlots(message).flatMap(({ data }) => storedId(data) ?? []),
      ),
    ),
  ];
}

function gone(filename: string | undefined) {
  return {
    type: "text" as const,
    text: `(The file "${filename ?? "File"}" is no longer stored.)`,
  };
}

/**
 * The history with the bytes of each stored file in place of its id, as
 * base64. The same file gives the same text in every turn, so the model's
 * cache of the history stays valid.
 */
function withData(
  history: readonly ModelMessage[],
  data: ReadonlyMap<string, string>,
): ModelMessage[] {
  const filled = <Part extends { type: string }>(each: Part) => {
    if (each.type !== "file" || !("data" in each)) return each;
    const id = storedId(each.data);
    if (id === null) return each;
    const base64 = data.get(id);
    return base64 === undefined
      ? gone("filename" in each ? String(each.filename) : undefined)
      : { ...each, data: { type: "data" as const, data: base64 } };
  };
  return history.map((message): ModelMessage => {
    if (typeof message.content === "string") return message;
    if (message.role === "user") {
      return { ...message, content: message.content.map(filled) };
    }
    if (message.role !== "tool") return message;
    return {
      ...message,
      content: message.content.map((each) =>
        each.type === "tool-result" && each.output.type === "content"
          ? {
              ...each,
              output: { ...each.output, value: each.output.value.map(filled) },
            }
          : each,
      ),
    };
  });
}

function base64(file: FileBytes): string {
  return Buffer.from(file.data).toString("base64");
}

/**
 * The messages with the bytes of each stored file in place of its id. It
 * reads the files that the turn has not read yet, so a file that a message
 * names is never missing because no one loaded it first.
 */
async function filled(
  context: Pick<TurnContext, "db" | "userId" | "conversationId" | "fileData">,
  messages: readonly ModelMessage[],
): Promise<ModelMessage[]> {
  const missing = ids(messages).filter((id) => !context.fileData.has(id));
  if (missing.length > 0) {
    const rows = await asViewer(context.db, context.userId, (tx) =>
      storedFiles.read(tx, context.conversationId, missing),
    );
    for (const [id, file] of rows) context.fileData.set(id, base64(file));
  }
  return withData(messages, context.fileData);
}

type ToolOutput = Extract<ToolResultPart["output"], { type: "content" }>;
type TextContent = Extract<ToolOutput["value"][number], { type: "text" }>;
type FileContent = Extract<ToolOutput["value"][number], { type: "file" }>;

/** What a tool gives the model when its result is a part of a file: a note, then the text, the bytes or a stored row. */
function toolOutput(
  note: string,
  part:
    | { text: string }
    | { mediaType: string; filename?: string; data: FileReference | string },
): ToolOutput {
  const said: TextContent = { type: "text", text: note };
  if ("text" in part) {
    const text: TextContent = { type: "text", text: part.text };
    return { type: "content", value: [said, text] };
  }
  const file: FileContent = {
    type: "file",
    mediaType: part.mediaType,
    filename: part.filename,
    data:
      typeof part.data === "string"
        ? { type: "data", data: part.data }
        : part.data,
  };
  return { type: "content", value: [said, file] };
}

/** The files of a user's message, as message parts that name stored rows. */
export const attachedFiles = {
  reference,
  part,
  filled,
  base64,
  toolOutput,
};
