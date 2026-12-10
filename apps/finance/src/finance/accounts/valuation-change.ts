/** A change larger than this share of the last value is flagged as large, and the person must confirm it. */
const LARGE_CHANGE_SHARE = 0.25;

export interface ValuationChange {
  changeMinor: number;
  isLarge: boolean;
}

/** The change from the last value to the typed one, both as the field shows them. */
export function valuationChange(
  current: number,
  next: number,
): ValuationChange {
  const changeMinor = next - current;
  const share = current === 0 ? null : changeMinor / Math.abs(current);
  return {
    changeMinor,
    isLarge: share !== null && Math.abs(share) > LARGE_CHANGE_SHARE,
  };
}
