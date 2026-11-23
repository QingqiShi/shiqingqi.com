import { XMLParser } from "fast-xml-parser";
import { asRecord } from "./as-record.ts";

const REPEATED = new Set(["item", "entry"]);
const BYTE_ORDER_MARK = /^\uFEFF/;

const parser = new XMLParser({
  ignoreAttributes: false,
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: (name) => REPEATED.has(name),
});

/**
 * The XML text as plain objects. Every value is a string; an element with
 * attributes is an object with its text in `#text` and each attribute in
 * `@_<name>`. `item` and `entry` are always arrays, also when a feed holds
 * only one.
 */
export function parseXml(text: string): Record<string, unknown> {
  const parsed = asRecord(parser.parse(text.replace(BYTE_ORDER_MARK, "")));
  if (!parsed) throw new Error("The answer is not XML.");
  return parsed;
}
