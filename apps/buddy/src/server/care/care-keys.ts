import type { PetCounters } from "#src/pet/types.ts";
import { buddyKeys } from "../store/buddy-keys.ts";
import type { BuddyKv } from "../store/types.ts";

/** The keys of the page's water and pat counts, in the order that `countersOf` reads them. */
const CARE_KEY_COUNT = 3;

export function careKeys(publicId: string) {
  return [
    buddyKeys.careWatered(publicId),
    buddyKeys.carePatted(publicId),
    buddyKeys.legacyCareFed(publicId),
  ] as const;
}

function countOf(value: string | null | undefined) {
  const count = Number(value ?? 0);
  return Number.isSafeInteger(count) && count > 0 ? count : 0;
}

/** The counts that the values of `careKeys` hold; 0 for a key that is missing. */
export function countersOf([watered, patted, legacyFed]: readonly (
  string | null | undefined
)[]): PetCounters {
  return {
    watered: countOf(watered) + countOf(legacyFed),
    patted: countOf(patted),
  };
}

/** The counts of each page in `publicIds`, in that order, from one MGET. */
export async function readCareCounts(
  kv: BuddyKv,
  publicIds: readonly string[],
): Promise<PetCounters[]> {
  if (publicIds.length === 0) return [];
  const values = await kv.getMany(
    publicIds.flatMap((publicId) => careKeys(publicId)),
  );
  return publicIds.map((_, index) =>
    countersOf(values.slice(index * CARE_KEY_COUNT)),
  );
}
