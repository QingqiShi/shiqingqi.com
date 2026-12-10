import { z } from "zod";
import { householdRepository } from "../db/repositories/household-repository.ts";
import type { FinanceDb } from "../db/types.ts";
import { financeJson } from "../http/finance-json.ts";
import {
  guardFinanceRequest,
  type FinanceRequestGuardDependencies,
} from "../http/guard-finance-request.ts";
import { readFinanceBody } from "../http/read-finance-body.ts";
import { runServerWrite } from "../sync/run-server-write.ts";
import { wireFields } from "../sync/wire-fields.ts";
import { isTimeZone } from "./is-time-zone.ts";

interface HouseholdHandlerDependencies extends FinanceRequestGuardDependencies {
  getDb: () => FinanceDb;
  now: () => Date;
}

const patchSchema = z
  .object({
    name: wireFields.name.optional(),
    timezone: z
      .string()
      .refine(isTimeZone, "Expected an IANA timezone")
      .optional(),
  })
  .strict();

/**
 * `PATCH /api/household`: renames the Household or changes its timezone. Only
 * the owner may call it. The base currency cannot change in v1. The Household
 * row is not a synced table, so the write advances the sync clock by hand,
 * and every device gets the row on its next pull.
 */
export function makeHouseholdHandler(
  dependencies: HouseholdHandlerDependencies,
) {
  return async (request: Request) => {
    const session = await guardFinanceRequest(dependencies, request, {
      write: true,
      owner: true,
    });
    if (session instanceof Response) return session;
    const patch = await readFinanceBody(request, patchSchema);
    if (patch instanceof Response) return patch;
    const { clock } = await runServerWrite(
      dependencies.getDb(),
      session.householdId,
      dependencies.now(),
      async (context) => {
        await householdRepository.update(context.scope, patch);
        context.markWritten();
      },
    );
    return financeJson({ clock });
  };
}
