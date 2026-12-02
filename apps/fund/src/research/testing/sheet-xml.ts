import { strToU8, zipSync } from "fflate";

type Cell = string | number;

/** An XLSX file with one sheet of these rows, as State Street writes its holdings files. */
export function sheetXml(
  rows: readonly (readonly [number, readonly Cell[]])[],
) {
  const strings: string[] = [];
  const index = (text: string) => {
    const found = strings.indexOf(text);
    if (found !== -1) return found;
    strings.push(text);
    return strings.length - 1;
  };
  const rowXml = rows
    .map(([number, cells]) => {
      const cellXml = cells
        .map((value, column) => {
          const reference = `${String.fromCharCode(65 + column)}${String(number)}`;
          return typeof value === "number"
            ? `<c r="${reference}" t="n"><v>${String(value)}</v></c>`
            : `<c r="${reference}" t="s"><v>${String(index(value))}</v></c>`;
        })
        .join("");
      return `<row r="${String(number)}">${cellXml}</row>`;
    })
    .join("");
  const sharedXml = strings
    .map((text, position) =>
      position === 0
        ? `<si><r><t>${text.slice(0, 5)}</t></r><r><t xml:space="preserve">${text.slice(5)}</t></r></si>`
        : `<si><t>${text}</t></si>`,
    )
    .join("");
  return zipSync({
    "xl/worksheets/sheet1.xml": strToU8(
      `<?xml version="1.0"?><worksheet><sheetData>${rowXml}</sheetData></worksheet>`,
    ),
    "xl/sharedStrings.xml": strToU8(
      `<?xml version="1.0"?><sst>${sharedXml}</sst>`,
    ),
  });
}

export const HOLDINGS_HEADER = [
  "Name",
  "Ticker",
  "Identifier",
  "SEDOL",
  "Weight",
  "Sector",
  "Shares Held",
  "Local Currency",
];
