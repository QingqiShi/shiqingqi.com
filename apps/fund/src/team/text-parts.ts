/** Divides `text` into parts of at most `limit` UTF-8 bytes, at the ends of lines. A line longer than `limit` is divided too. */
export function textParts(text: string, limit: number): string[] {
  const parts: string[] = [];
  let part = "";
  let bytes = 0;
  const close = () => {
    parts.push(part);
    part = "";
    bytes = 0;
  };
  for (const line of text.split(/(?<=\n)/)) {
    const size = Buffer.byteLength(line);
    if (bytes > 0 && bytes + size > limit) close();
    if (size <= limit) {
      part += line;
      bytes += size;
      continue;
    }
    for (const char of line) {
      const charSize = Buffer.byteLength(char);
      if (bytes + charSize > limit) close();
      part += char;
      bytes += charSize;
    }
  }
  if (bytes > 0 || parts.length === 0) close();
  return parts;
}
