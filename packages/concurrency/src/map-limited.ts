/**
 * Runs `worker` on each item, with at most `limit` running at once, and
 * resolves with the results in the order of the items. It copies the items
 * first, so a change to the array during the run has no effect.
 */
export async function mapLimited<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const list = [...items];
  const results: R[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, list.length) }, async () => {
      while (next < list.length) {
        const index = next++;
        results[index] = await worker(list[index], index);
      }
    }),
  );
  return results;
}
