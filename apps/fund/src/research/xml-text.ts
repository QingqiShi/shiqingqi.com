/** The text of an element from `parseXml`, whether or not it has attributes; null when it has no text. */
export function xmlText(node: unknown): string | null {
  if (typeof node === "string") return node;
  if (typeof node === "object" && node !== null && "#text" in node) {
    const text = node["#text"];
    return typeof text === "string" ? text : String(text);
  }
  return null;
}
