import { stable } from "./summarize-change.ts";
import type { TripRevision } from "./trip-history.ts";

/**
 * Maps the number of each restoring revision to the older revision it puts
 * back. A revision is a restore when its trip equals an older revision's trip
 * but not the trip of the revision right before it. It puts back the newest
 * such older revision. `revisions` is newest first, as the history lists them.
 */
export function restoredFrom(
  revisions: readonly TripRevision[],
): Map<number, TripRevision> {
  const restores = new Map<number, TripRevision>();
  const newestWith = new Map<string, TripRevision>();
  revisions.toReversed().forEach((revision, index, oldestFirst) => {
    if (!revision.trip) return;
    const key = stable(revision.trip);
    const same = newestWith.get(key);
    if (same && same !== oldestFirst.at(index - 1)) {
      restores.set(revision.number, same);
    }
    newestWith.set(key, revision);
  });
  return restores;
}
