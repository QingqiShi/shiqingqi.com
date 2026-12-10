const PART = /^[0-9A-Za-z][0-9A-Za-z._-]*$/;

/** Throws for a pathname with a part that is empty, that does not start with a letter or digit (so `.` and `..` are out), or that has a character other than letters, digits, `.`, `_` and `-`. */
export function checkPathname(pathname: string): string {
  const parts = pathname.split("/");
  if (parts.length === 0 || !parts.every((part) => PART.test(part))) {
    throw new Error(`Not a blob pathname: ${JSON.stringify(pathname)}`);
  }
  return pathname;
}
