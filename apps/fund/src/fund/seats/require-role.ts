import { PlatformError } from "../platform-error.ts";
import type { Seat } from "../types.ts";

/** The only roles the platform gives meaning to. Any other role is the runner's own. */
export type PlatformRole = "pm" | "risk" | "analyst";

const ROLE_NAMES: Record<PlatformRole, string> = {
  pm: "the portfolio manager",
  risk: "the risk officer",
  analyst: "an analyst",
};

export function requireRole(
  seat: Pick<Seat, "id" | "role">,
  role: PlatformRole,
  action: string,
): void {
  if (seat.role !== role) {
    throw new PlatformError(
      403,
      "wrong_role",
      `Only ${ROLE_NAMES[role]} can ${action}.`,
    );
  }
}
