/**
 * The key that makes two Payee names the same: letters and digits only,
 * lower-cased, accents removed, and "&" replaced by "and". "Marks & Spencer",
 * "MARKS AND SPENCER" and "Marks-and-Spencer." all give one key.
 */
export function payeeNameKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("&", "and")
    .replace(/[^\p{L}\p{N}]/gu, "");
}
