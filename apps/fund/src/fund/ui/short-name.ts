/** An analyst's name up to its first "&" or "and", without the word "Analyst". */
export function shortName(name: string): string {
  return name
    .replace(/\s*\banalyst\b\s*/i, " ")
    .split(/\s+(?:&|and)\s+/i)[0]
    .trim();
}
