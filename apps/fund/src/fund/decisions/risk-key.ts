/** A main risk as the key that cases share: trimmed, lowercase, with one hyphen for each run of spaces. */
export function riskKey(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, "-");
}
