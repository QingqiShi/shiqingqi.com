/**
 * The date of the close that the NAV is as of: the oldest of the holdings'
 * last close dates. This stops a holding with a stale price from making an
 * old NAV look current. Null when no holding has a close.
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
