/** How many rows a long list shows at first, and how many each press adds. */
const PAGE_ROWS = 30;

/** How many rows of a long list to show, from the page's `show` query parameter. */
export function shownCount(value: string | string[] | undefined): number {
  return typeof value === "string" && /^[1-9]\d{0,3}$/.test(value)
    ? Math.max(Number(value), PAGE_ROWS)
    : PAGE_ROWS;
}

/** The `show` parameter for the next press. */
export function nextShownCount(shown: number): number {
  return shown + PAGE_ROWS;
}
