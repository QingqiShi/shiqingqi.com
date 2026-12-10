const UTF8_BOM = [0xef, 0xbb, 0xbf];
const PROLOG_BYTES = 256;

function declaredCharset(bytes: Uint8Array, contentType: string | null) {
  if (UTF8_BOM.every((byte, index) => bytes[index] === byte)) return "utf-8";
  const fromHeader = /charset=["']?([^;"'\s]+)/i.exec(contentType ?? "")?.[1];
  if (fromHeader) return fromHeader;
  const prolog = new TextDecoder("latin1").decode(
    bytes.subarray(0, PROLOG_BYTES),
  );
  return (
    /^\s*<\?xml[^>]*\bencoding=["']([^"']+)["']/.exec(prolog)?.[1] ?? "utf-8"
  );
}

/**
 * Decodes the body of an answer in the charset that the answer declares: by
 * a byte order mark, the `charset` of `contentType`, or the encoding of an
 * XML prolog, and UTF-8 otherwise. A byte order mark stays in the text.
 */
export function decodeBody(
  bytes: Uint8Array,
  contentType: string | null,
): string {
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(declaredCharset(bytes, contentType), {
      ignoreBOM: true,
    });
  } catch {
    decoder = new TextDecoder("utf-8", { ignoreBOM: true });
  }
  return decoder.decode(bytes);
}
