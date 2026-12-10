import { decodeEntities } from "./decode-entities.ts";

const MARKUP =
  /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<![^>]*>|<(\/?)([a-zA-Z][\w:.-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
const SKIPPED = new Set(["head", "script", "style", "ix:header"]);
const BLOCK = new Set([
  "address",
  "blockquote",
  "br",
  "caption",
  "center",
  "dd",
  "div",
  "dl",
  "dt",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "li",
  "ol",
  "p",
  "pre",
  "table",
  "tr",
  "ul",
]);
const CELL = new Set(["td", "th"]);
const VOID = new Set(["br", "hr", "img", "input", "link", "meta", "wbr"]);
const HIDDEN = /display\s*:\s*none/i;

function tidy(text: string): string {
  return text
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line !== "")
    .join("\n");
}

type Piece =
  | { kind: "text"; text: string }
  | { kind: "tag"; closing: boolean; name: string; attributes: string };

/**
 * The text and the tags of a document, in order. A comment, a processing
 * instruction and a declaration give nothing, and a CDATA section gives its
 * content as text.
 */
function* pieces(source: string): Generator<Piece> {
  let last = 0;
  for (const match of source.matchAll(MARKUP)) {
    if (match.index > last) {
      yield { kind: "text", text: source.slice(last, match.index) };
    }
    last = match.index + match[0].length;
    // A group that did not take part in the match is undefined, though the
    // type does not show it.
    const [, cdata, slash, name, attributes] = match;
    if (name) {
      yield { kind: "tag", closing: slash === "/", name, attributes };
    } else if (cdata) {
      yield { kind: "text", text: cdata };
    }
  }
  if (last < source.length) yield { kind: "text", text: source.slice(last) };
}

function htmlLines(html: string): string {
  let out = "";
  let skip: { name: string; depth: number } | null = null;
  for (const piece of pieces(html)) {
    if (piece.kind === "text") {
      if (!skip) out += piece.text;
      continue;
    }
    const name = piece.name.toLowerCase();
    const selfClosing = piece.attributes.trimEnd().endsWith("/");
    if (skip) {
      if (name === skip.name && !selfClosing) {
        skip.depth += piece.closing ? -1 : 1;
        if (skip.depth === 0) skip = null;
      }
      continue;
    }
    if (
      !piece.closing &&
      !selfClosing &&
      !VOID.has(name) &&
      (SKIPPED.has(name) || HIDDEN.test(piece.attributes))
    ) {
      skip = { name, depth: 1 };
      continue;
    }
    if (BLOCK.has(name)) out += "\n";
    else if (CELL.has(name)) out += " ";
  }
  return tidy(decodeEntities(out));
}

function xmlLines(xml: string): string {
  const lines: string[] = [];
  const stack: string[] = [];
  let raw = "";
  const addText = () => {
    const text = decodeEntities(raw).replace(/\s+/g, " ").trim();
    raw = "";
    if (text === "") return;
    const name = stack.at(-1) ?? "text";
    // Ownership forms wrap most fields in a `value` element, so such a
    // value takes the name of the field around it.
    const label = name === "value" ? (stack.at(-2) ?? name) : name;
    lines.push(`${label}: ${text}`);
  };
  for (const piece of pieces(xml)) {
    if (piece.kind === "text") {
      raw += piece.text;
      continue;
    }
    addText();
    if (piece.closing) stack.pop();
    else if (!piece.attributes.trimEnd().endsWith("/")) {
      stack.push(piece.name.replace(/^[\w.-]+:/, ""));
    }
  }
  addText();
  return lines.join("\n");
}

/**
 * A filed document as text for a reader, converted by the extension of its
 * `name`. HTML becomes lines of text without the hidden parts (the inline
 * XBRL header and every element styled `display:none`). XML becomes one
 * `element: value` line for each value, named after the element around the
 * `value` element. Any other text stays as given. Throws when no text is
 * left.
 */
export function filingText(body: string, name: string): string {
  const extension = name.toLowerCase().split(".").at(-1);
  const text =
    extension === "htm" || extension === "html"
      ? htmlLines(body)
      : extension === "xml"
        ? xmlLines(body)
        : body.trim();
  if (text === "") throw new Error(`${name} holds no text.`);
  return text;
}
