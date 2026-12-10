import "server-only";
import { requireAuthSecret } from "../auth/get-auth-secret.ts";
import { getBuddyBackend } from "../store/get-buddy-backend.ts";
import { makeMacRegistry } from "./make-mac-registry.ts";

export function getMacRegistry() {
  return makeMacRegistry({
    kv: getBuddyBackend().kv,
    secret: requireAuthSecret(),
  });
}
