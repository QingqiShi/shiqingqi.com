import { stable } from "./summarize-change.ts";
import type { TripRevision } from "./trip-history.ts";

/**
 * The older revision that each restored revision puts back, by revision.
 * A revision whose trip is the same as an older revision's, but not the same
 * as the revision right before it, is a restore of the newest such revision.
 * `revisions` is newest first, as the history lists them.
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
