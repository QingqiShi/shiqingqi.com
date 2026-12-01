import {
  readDocuments,
  type DocumentsQuery,
  type ReadDocument,
} from "./read-documents.ts";
import type { SourceFailure } from "./source-failure.ts";

/** `readDocuments` for one key. */
export async function readDocument<T>(
  context: { dir: string; now: Date },
  {
    key,
    file,
    fetch,
    what,
    retry,
    ...rest
  }: Omit<DocumentsQuery<T>, "keys" | "file" | "fetch" | "what" | "retry"> & {
    key: string;
    file: string;
    fetch: () => Promise<string>;
    what: string;
    retry: string;
  },
): Promise<{ document: ReadDocument<T>; fetchFailures: SourceFailure[] }> {
  const { documents, fetchFailures } = await readDocuments(context, {
    ...rest,
    keys: [key],
    file: () => file,
    fetch,
    what: () => what,
    retry: () => retry,
  });
  const document = documents.get(key);
  if (!document) throw new Error(`readDocuments gave no document for ${key}`);
  return { document, fetchFailures };
}
