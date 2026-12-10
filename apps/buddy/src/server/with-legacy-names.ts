import type { PetCounters, PetQuota, PublicPetState } from "#src/pet/types.ts";

/**
 * The Mac app is built outside this repository and still reads the names that
 * the glossary replaced. Every reply the Mac app reads carries the old and the
 * new names, until a Mac app that reads the new names is released.
 */

export function legacyCareCounts(counts: PetCounters) {
  return { fed: counts.watered, patted: counts.patted };
}

function legacyQuota(quota: PetQuota | null) {
  if (quota === null) return null;
  return {
    ...quota,
    five: quota.fiveHour,
    week: quota.sevenDay,
    samples: quota.samples.map((sample) => ({
      ...sample,
      ...(sample.fiveHour === undefined ? {} : { five: sample.fiveHour }),
      ...(sample.sevenDay === undefined ? {} : { week: sample.sevenDay }),
    })),
  };
}

type PetStateWithoutPageCare = Omit<PublicPetState, "pageCare"> & {
  pageCare?: PetCounters;
};

/** The state with the old names added next to the new ones. */
export function withLegacyNames(state: PetStateWithoutPageCare) {
  return {
    ...state,
    user: state.publicId,
    quota: legacyQuota(state.quota),
    party: state.prCelebration,
    growth: state.level,
    pet: legacyCareCounts(state.macCare),
    ...(state.pageCare === undefined
      ? {}
      : { visitors: legacyCareCounts(state.pageCare) }),
  };
}
