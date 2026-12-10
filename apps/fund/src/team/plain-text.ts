const MAX_ROW_CHARS = 80;

type Scalar = string | number | boolean | null;

type Row = Record<string, Scalar>;

function isScalar(value: unknown): value is Scalar {
  return (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isEmpty(value: unknown): boolean {
  return Array.isArray(value)
    ? value.length === 0
    : isRecord(value) && Object.keys(value).length === 0;
}

function scalarText(value: Scalar): string {
  return value === "" ? '""' : String(value);
}

function fitsCell(value: unknown): value is Scalar {
  return isScalar(value) && !scalarText(value).includes("\n");
}

function isRow(value: unknown): value is Row {
  return isRecord(value) && Object.values(value).every(fitsCell);
}

function table(rows: Row[]): string[] | undefined {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  if (columns.length === 0) return undefined;
  const cell = (value: Scalar | undefined) =>
    value === undefined ? "" : scalarText(value).replaceAll("|", "\\|");
  const lines = [
    `| ${columns.join(" | ")} |`,
    `|${columns.map(() => "---|").join("")}`,
    ...rows.map(
      (row) => `| ${columns.map((column) => cell(row[column])).join(" | ")} |`,
    ),
  ];
  return lines.every((line) => line.length <= MAX_ROW_CHARS)
    ? lines
    : undefined;
}

const indented = (lines: string[]) =>
  lines.map((line) => (line === "" ? "" : `  ${line}`));

function listLines(items: unknown[]): string[] {
  if (items.length >= 2 && items.every(isRow)) {
    const rows = table(items);
    if (rows !== undefined) return rows;
  }
  return items.flatMap((item) => {
    const [first = "", ...rest] = block(item);
    return [`- ${first}`, ...indented(rest)];
  });
}

function fieldLines(key: string, value: unknown): string[] {
  if (isEmpty(value)) return [`${key}: (none)`];
  if (!isScalar(value)) return [`${key}:`, ...indented(block(value))];
  const text = scalarText(value);
  return text.includes("\n")
    ? [`${key}: |`, ...indented(text.split("\n"))]
    : [`${key}: ${text}`];
}

function block(value: unknown): string[] {
  if (isScalar(value)) return scalarText(value).split("\n");
  if (isEmpty(value)) return ["(none)"];
  if (Array.isArray(value)) return listLines(value);
  if (isRecord(value)) {
    return Object.entries(value).flatMap(([key, item]) =>
      fieldLines(key, item),
    );
  }
  return [];
}

/**
 * Writes `value` as text for a model or a person to read, not as JSON. A
 * record becomes `key: value` lines, with a nested value indented under its
 * key. A list becomes lines that start with `- `. A text of several lines
 * goes indented under `key: |`. A list of records becomes a table when
 * every row fits in 80 characters, a line on a phone.
 */
export function plainText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === undefined) return "null";
  const parsed: unknown = JSON.parse(JSON.stringify(value));
  return block(parsed).join("\n");
}

/**
 * `plainText(value)` in a fenced code block, for a part of a message that
 * the site shows as Markdown, which would otherwise join its lines. The
 * fence is longer than any run of backticks in the text.
 */
export function fencedText(value: unknown): string {
  const text = plainText(value);
  const longest = Math.max(
    0,
    ...(text.match(/`+/g) ?? []).map((run) => run.length),
  );
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}\n${text}\n${fence}`;
}
