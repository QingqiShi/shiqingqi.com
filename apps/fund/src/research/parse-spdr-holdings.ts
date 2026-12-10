import { XMLParser } from "fast-xml-parser";
import { unzipSync } from "fflate";

/** A stock symbol in Yahoo's form, which this app uses for every symbol: `AAPL`, `BRK-B`. */
export const YAHOO_STOCK_SYMBOL = /^[A-Z]{1,5}(-[A-Z])?$/;

const FILE_TICKER = /^[A-Z]{1,5}(\.[A-Z])?$/;
const SHEET = "xl/worksheets/sheet1.xml";
const SHARED_STRINGS = "xl/sharedStrings.xml";
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const COLUMNS = {
  name: "Name",
  ticker: "Ticker",
  cusip: "Identifier",
  sedol: "SEDOL",
  currency: "Local Currency",
} as const;

export interface SpdrMember {
  /** In Yahoo's form, such as `BRK-B`. */
  symbol: string;
  name: string;
  cusip: string;
}

export interface SpdrHoldings {
  fundName: string;
  fundTicker: string;
  /** The date of the holdings, `YYYY-MM-DD`. */
  asOf: string;
  members: SpdrMember[];
}

const parser = new XMLParser({
  ignoreAttributes: false,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  isArray: (name) => ["si", "r", "row", "c"].includes(name),
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function record(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** The text of a `t` element, which is an object with `#text` when it has attributes. */
function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  const text = record(value)["#text"];
  return typeof text === "string" ? text : "";
}

function sharedStrings(xml: string | undefined): string[] {
  if (xml === undefined) return [];
  return list(record(record(parser.parse(xml)).sst).si).map((item) => {
    const si = record(item);
    if (si.t !== undefined) return textOf(si.t);
    return list(si.r)
      .map((run) => textOf(record(run).t))
      .join("");
  });
}

function columnOf(reference: string): string {
  return /^[A-Z]+/.exec(reference)?.[0] ?? "";
}

/** Each row's cells by column letter, with the shared strings resolved. */
function readRows(
  xml: string,
  strings: readonly string[],
): { number: number; cells: Map<string, string> }[] {
  const sheet = record(record(parser.parse(xml)).worksheet);
  return list(record(sheet.sheetData).row).map((item) => {
    const row = record(item);
    const cells = new Map<string, string>();
    for (const cellItem of list(row.c)) {
      const cell = record(cellItem);
      const reference = typeof cell["@_r"] === "string" ? cell["@_r"] : "";
      const type = cell["@_t"];
      const raw =
        type === "inlineStr" ? textOf(record(cell.is).t) : textOf(cell.v);
      const value = type === "s" ? (strings[Number(raw)] ?? "") : raw;
      cells.set(columnOf(reference), value.trim());
    }
    return {
      number: typeof row["@_r"] === "string" ? Number(row["@_r"]) : NaN,
      cells,
    };
  });
}

function asOfDate(line: string): string {
  const match = /As of (\d{1,2})-([A-Za-z]{3})-(\d{4})/.exec(line);
  const month = match ? MONTHS.indexOf(match[2]) + 1 : 0;
  if (!match || month === 0) {
    throw new Error(
      `The holdings file gives no date in the form "As of DD-Mon-YYYY" (it says "${line}").`,
    );
  }
  return `${match[3]}-${String(month).padStart(2, "0")}-${match[1].padStart(2, "0")}`;
}

/**
 * Reads State Street's daily holdings XLSX of an SPDR fund. The fund's
 * name, ticker and as-of date come from the lines above the table, and the
 * stocks from the table itself. A row is a stock when it has a SEDOL, is in
 * USD and has a plain ticker, which excludes cash and the other rows. The
 * table ends at its first empty row. Throws when the file has another
 * shape.
 */
export function parseSpdrHoldings(bytes: Uint8Array): SpdrHoldings {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (file) => file.name === SHEET || file.name === SHARED_STRINGS,
    });
  } catch {
    throw new Error("The holdings file is not an XLSX file.");
  }
  if (!Object.hasOwn(files, SHEET)) {
    throw new Error(`The holdings file has no ${SHEET}.`);
  }
  const decoder = new TextDecoder();
  const rows = readRows(
    decoder.decode(files[SHEET]),
    sharedStrings(
      Object.hasOwn(files, SHARED_STRINGS)
        ? decoder.decode(files[SHARED_STRINGS])
        : undefined,
    ),
  ).sort((a, b) => a.number - b.number);

  const label = (text: string) =>
    rows.find((row) => row.cells.get("A") === text)?.cells.get("B") ?? "";
  const fundName = label("Fund Name:");
  const fundTicker = label("Ticker Symbol:");
  const holdingsLine = label("Holdings:");
  if (fundName === "" || fundTicker === "" || holdingsLine === "") {
    throw new Error(
      'The holdings file does not start with the lines "Fund Name:", "Ticker Symbol:" and "Holdings:".',
    );
  }
  const asOf = asOfDate(holdingsLine);

  const headerIndex = rows.findIndex((row) =>
    [...row.cells.values()].includes(COLUMNS.ticker),
  );
  const header = headerIndex === -1 ? undefined : rows[headerIndex];
  const column = new Map<string, string>();
  for (const [letter, text] of header?.cells ?? []) column.set(text, letter);
  const missing = Object.values(COLUMNS).filter((name) => !column.has(name));
  if (header === undefined || missing.length > 0) {
    throw new Error(
      `The holdings file has no header row with the columns ${Object.values(COLUMNS).join(", ")}${header === undefined ? "" : ` (missing: ${missing.join(", ")})`}.`,
    );
  }
  const cellOf = (
    row: (typeof rows)[number],
    name: (typeof COLUMNS)[keyof typeof COLUMNS],
  ) => row.cells.get(column.get(name) ?? "") ?? "";

  const members: SpdrMember[] = [];
  let expected = header.number + 1;
  for (const row of rows.slice(headerIndex + 1)) {
    const isEmpty = [...row.cells.values()].every((value) => value === "");
    if (row.number !== expected || isEmpty) break;
    expected += 1;
    const ticker = cellOf(row, COLUMNS.ticker);
    if (
      cellOf(row, COLUMNS.sedol) === "-" ||
      cellOf(row, COLUMNS.currency) !== "USD" ||
      !FILE_TICKER.test(ticker)
    ) {
      continue;
    }
    members.push({
      symbol: ticker.replace(".", "-"),
      name: cellOf(row, COLUMNS.name),
      cusip: cellOf(row, COLUMNS.cusip),
    });
  }
  return { fundName, fundTicker, asOf, members };
}
