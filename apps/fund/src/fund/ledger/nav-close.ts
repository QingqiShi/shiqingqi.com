/**
 * The close the NAV is as of: the oldest of the holdings' last closes, so
 * that one holding left behind does not pass for a current NAV. Null when
 * no holding has a close.
 */
export function navClose(
  positions: readonly { priceDate: string | null }[],
): string | null {
  return (
    positions
      .flatMap(({ priceDate }) => (priceDate === null ? [] : [priceDate]))
      .toSorted()
      .at(0) ?? null
  );
}
