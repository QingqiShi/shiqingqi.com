const PART = /^[0-9A-Za-z][0-9A-Za-z._-]*$/;

/** Refuses a pathname with a part that is empty, a dot part, or a character outside letters, digits, `.`, `_` and `-`. */
export function checkPathname(pathname: string): string {
  const parts = pathname.split("/");
  if (parts.length === 0 || !parts.every((part) => PART.test(part))) {
    throw new Error(`Not a blob pathname: ${JSON.stringify(pathname)}`);
  }
  return pathname;
}
