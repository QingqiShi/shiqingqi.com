import { asRecord } from "./as-record.ts";
import { parseXml } from "./parse-xml.ts";
import { xmlText } from "./xml-text.ts";

export interface TreasuryYields {
  /** By date, oldest first. Each maturity is a percentage; null when the file marks it null. */
  rows: ({ date: string } & Record<string, number | string | null>)[];
  /** Each readable name of a row and the file's own field name for it. */
  fields: Record<string, string>;
}

const MATURITY = /^BC_(\d+)(?:_(\d+))?(MONTH|YEAR)(DISPLAY)?$/;
const LEFT_OUT = new Set(["Id", "NEW_DATE"]);

/** A readable name for a field of the file, such as `10yr` for `BC_10YEAR` and `1.5mo` for `BC_1_5MONTH`. */
function readableName(field: string): string {
  const match = MATURITY.exec(field);
  if (!match) return field;
  const [, whole, fraction, unit, display] = match;
  return `${whole}${fraction ? `.${fraction}` : ""}${unit === "MONTH" ? "mo" : "yr"}${display ? "Display" : ""}`;
}

function value(node: unknown): number | string | null {
  if (asRecord(node)?.["@_m:null"] === "true") return null;
  const text = xmlText(node)?.trim() ?? "";
  if (text === "") return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : text;
}

/**
 * The daily par yield curve rates of one month file of the US Treasury, an
 * Atom feed with one `entry` for each day. A month with no entry gives no
 * row. Throws when the text is not such a feed.
 */
export function parseTreasuryYields(body: string): TreasuryYields {
  const feed = asRecord(parseXml(body).feed);
  if (!feed) throw new Error("The answer is not an Atom feed.");
  const entries = Array.isArray(feed.entry) ? feed.entry : [];
  const fields: Record<string, string> = {};
  const rows = entries.flatMap((entry: unknown) => {
    const properties = asRecord(
      asRecord(asRecord(entry)?.content)?.["m:properties"],
    );
    const date = xmlText(properties?.["d:NEW_DATE"])?.slice(0, 10);
    if (!properties || !date) return [];
    const row: { date: string } & Record<string, number | string | null> = {
      date,
    };
    for (const [name, node] of Object.entries(properties)) {
      if (!name.startsWith("d:")) continue;
      const field = name.slice(2);
      if (LEFT_OUT.has(field)) continue;
      const readable = readableName(field);
      fields[readable] = field;
      row[readable] = value(node);
    }
    return [row];
  });
  return { rows: rows.sort((a, b) => a.date.localeCompare(b.date)), fields };
}
