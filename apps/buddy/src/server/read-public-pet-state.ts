import { unstable_cache } from "next/cache";
import "server-only";
import type { PublicPetState } from "#src/pet/types.ts";
import { readPetState } from "./snapshot/read-pet-state.ts";
import { getBuddyBackend } from "./store/get-buddy-backend.ts";

/** The cache tag of the page's read of `publicId`. The visibility toggle expires it. */
export function petStateTag(publicId: string) {
  return `buddy-pet-state:${publicId}`;
}

/** Null for a public id that no account has and for a private page. */
export function readPublicPetState(
  publicId: string,
): Promise<PublicPetState | null> {
  return readPetState(getBuddyBackend().kv, publicId, { withPageCare: true });
}

export function readCachedPublicPetState(
  publicId: string,
): Promise<PublicPetState | null> {
  return unstable_cache(
    () => readPublicPetState(publicId),
    ["buddy-public-pet-state", publicId],
    { revalidate: 30, tags: [petStateTag(publicId)] },
  )();
}

/** The owner's own view, also of a private page. Not cached, so the owner sees the toggle's result at once. */
export function readOwnPetState(
  publicId: string,
): Promise<PublicPetState | null> {
  return readPetState(getBuddyBackend().kv, publicId, {
    includePrivate: true,
    withPageCare: true,
  });
}
