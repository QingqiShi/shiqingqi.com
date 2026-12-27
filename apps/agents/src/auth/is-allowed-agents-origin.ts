import { isAllowedOrigin } from "@tuja/server-auth/is-allowed-origin";
import { BASE_URL } from "#src/constants.ts";

export function isAllowedAgentsOrigin(origin: string): boolean {
  return isAllowedOrigin(origin, [BASE_URL]);
}
