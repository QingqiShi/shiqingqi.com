import { revalidateTag } from "next/cache";
import "server-only";
import { getBuddyDb } from "../db/get-buddy-db.ts";
import { getMacRegistry } from "../macs/get-mac-registry.ts";
import { petStateTag, readOwnPetState } from "../read-public-pet-state.ts";
import { makeAccountHandlers } from "./make-account-handlers.ts";

export function getAccountHandlers() {
  return makeAccountHandlers({
    getDb: getBuddyDb,
    registry: getMacRegistry(),
    readOwnPetState,
    onVisibilityChanged: (publicId) => {
      revalidateTag(petStateTag(publicId), { expire: 0 });
    },
    now: () => new Date(),
  });
}
