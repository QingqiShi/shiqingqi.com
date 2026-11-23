import { PlatformError } from "../platform-error.ts";
import type { Seat } from "../types.ts";
import {
  PLAYBOOK_PATH,
  privateOwner,
  RISK_POLICY_PATH,
  THESIS_PATH,
} from "./check-file-path.ts";

/**
 * Refuses a write or a delete of the investment thesis or the playbook by
 * a seat that is not the portfolio manager, of the risk policy by a seat that is not the
 * risk officer, and of a file under `private/<x>/` by a seat whose id is
 * not `<x>`. Every seat reads the thesis and the risk policy.
 */
export function requireFileWriter(
  seat: Pick<Seat, "id" | "role">,
  path: string,
): void {
  const owner = privateOwner(path);
  if (owner !== undefined && owner !== seat.id) {
    throw new PlatformError(
      403,
      "not_your_folder",
      "This file is in a colleague's own folder, which only that colleague can change.",
    );
  }
  if (path === THESIS_PATH && seat.role !== "pm") {
    throw new PlatformError(
      403,
      "wrong_role",
      "Only the portfolio manager writes the investment thesis (thesis.md). To have it changed, make your case to the portfolio manager.",
    );
  }
  if (path === PLAYBOOK_PATH && seat.role !== "pm") {
    throw new PlatformError(
      403,
      "wrong_role",
      "Only the portfolio manager writes the playbook (playbook.md). To have it changed, make your case to the portfolio manager.",
    );
  }
  if (path === RISK_POLICY_PATH && seat.role !== "risk") {
    throw new PlatformError(
      403,
      "wrong_role",
      "Only the risk officer writes the risk policy (risk-policy.md). To have it changed, make your case to the risk officer.",
    );
  }
}
