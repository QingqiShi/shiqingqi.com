/** The `version` of a page's query as a version number, or undefined when it is not one. */
export function versionParam(
  value: string | string[] | undefined,
): number | undefined {
  if (typeof value !== "string" || !/^[1-9]\d{0,8}$/.test(value)) {
    return undefined;
  }
  return Number(value);
}
