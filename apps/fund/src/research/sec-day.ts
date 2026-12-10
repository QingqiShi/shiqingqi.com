const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];

/** Converts a day written as in the SEC's data sets, `30-JUN-2026` or `01jun2026`, to YYYY-MM-DD. Null for any other text. */
export function secDay(text: string): string | null {
  const match = /^(\d{2})-?([a-z]{3})-?(\d{4})$/i.exec(text.trim());
  if (!match) return null;
  const month = MONTHS.indexOf(match[2].toLowerCase());
  if (month < 0) return null;
  return `${match[3]}-${String(month + 1).padStart(2, "0")}-${match[1]}`;
}
