/** The new value of a timestamp such as `deletedAt`, given the upsert's flag such as `deleted`. Unchanged when the upsert has no flag. */
export function stampAfter(
  flag: boolean | undefined,
  current: string | null,
  now: string,
) {
  if (flag === undefined) return current;
  return flag ? now : null;
}
