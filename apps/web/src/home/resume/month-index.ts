/** The number of a month on one long count, so that a difference is a duration. */
export function monthIndex(year: number, month: number) {
  return year * 12 + month - 1;
}
