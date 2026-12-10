import "server-only";
import { getBuddyDb } from "../db/get-buddy-db.ts";
import { getMacRegistry } from "./get-mac-registry.ts";
import { makeMacHandlers } from "./make-mac-handlers.ts";

export function getMacHandlers() {
  return makeMacHandlers({
    getDb: getBuddyDb,
    registry: getMacRegistry(),
    now: () => new Date(),
  });
}
