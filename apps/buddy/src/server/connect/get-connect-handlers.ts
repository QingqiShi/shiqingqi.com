import "server-only";
import { getBuddyDb } from "../db/get-buddy-db.ts";
import { clientIp } from "../http/client-ip.ts";
import { getMacRegistry } from "../macs/get-mac-registry.ts";
import { getBuddyBackend } from "../store/get-buddy-backend.ts";
import { makeConnectHandlers } from "./make-connect-handlers.ts";

export function getConnectHandlers() {
  return makeConnectHandlers({
    kv: getBuddyBackend().kv,
    getDb: getBuddyDb,
    registry: getMacRegistry(),
    now: () => new Date(),
    clientIp,
  });
}
