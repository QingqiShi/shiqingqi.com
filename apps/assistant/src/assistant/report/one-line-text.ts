/**
 * Turns text into one line, for a title that comes from outside the app: each
 * run of line breaks and other control characters becomes one space. That also
 * removes NUL, which Postgres refuses.
 */
export function oneLineText(text: string): string {
  return text.replaceAll(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").trim();
}
