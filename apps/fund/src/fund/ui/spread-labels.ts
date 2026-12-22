/**
 * Moves labels apart that would overlap: each centre in `centres`, from the
 * top down, ends at least `size` below the one before it, and every label
 * lies between 0 and `length`, which must have room for all of them.
 */
export function spreadLabels(
  centres: readonly number[],
  { size, length }: { size: number; length: number },
): number[] {
  const spread: number[] = [];
  for (const centre of centres) {
    spread.push(Math.max(centre, (spread.at(-1) ?? -size / 2) + size));
  }
  for (let index = spread.length - 1; index >= 0; index -= 1) {
    const most = (spread.at(index + 1) ?? length + size / 2) - size;
    spread[index] = Math.min(spread[index], most);
  }
  return spread;
}
