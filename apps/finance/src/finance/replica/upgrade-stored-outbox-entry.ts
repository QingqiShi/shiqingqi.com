import { z } from "zod";
import { mutationSchema } from "../sync/mutation-schema.ts";
import type { OutboxEntry } from "./types.ts";

const storedMutationSchema = z.object({
  id: z.string(),
  name: z.string(),
  args: z.unknown(),
});
const storedTransactionArgsSchema = z.looseObject({ ruleId: z.unknown() });

/**
 * An Outbox entry that an older version of the code stored, in the names of
 * today: `upsertRule` is `upsertRecurringRule`, and a new Transaction names its
 * recurring rule in `recurringRuleId`, not `ruleId`. The Outbox survives a
 * schema version change, so the entries of a device can be as old as the
 * device's last visit.
 */
export function upgradeStoredOutboxEntry(entry: OutboxEntry): OutboxEntry {
  const stored = storedMutationSchema.safeParse(entry.mutation);
  if (!stored.success) return entry;
  const { id, name, args } = stored.data;
  let upgraded: unknown = null;
  if (name === "upsertRule") {
    upgraded = { id, name: "upsertRecurringRule", args };
  } else if (name === "createTransaction") {
    const withRuleId = storedTransactionArgsSchema.safeParse(args);
    if (withRuleId.success) {
      const { ruleId, ...rest } = withRuleId.data;
      upgraded = { id, name, args: { ...rest, recurringRuleId: ruleId } };
    }
  }
  const parsed = mutationSchema.safeParse(upgraded);
  return parsed.success ? { ...entry, mutation: parsed.data } : entry;
}
