/**
 * The text as Postgres stores it: `text` and `jsonb` refuse NUL, and `jsonb`
 * refuses one half of a surrogate pair, which a cut can leave.
 */
export function storableText(value: string): string {
  return value.replaceAll("\u0000", "").toWellFormed();
}
