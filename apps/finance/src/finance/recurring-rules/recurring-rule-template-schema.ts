import { z } from "zod";
import { wireFields } from "../sync/wire-fields.ts";

/** What a Recurring rule writes into each Transaction it produces. */
export const recurringRuleTemplateSchema = z.object({
  kind: z.enum(["expense", "income", "transfer"]),
  categoryId: wireFields.id.nullable().default(null),
  payeeId: wireFields.id.nullable().default(null),
  memberId: wireFields.id.nullable().default(null),
  note: wireFields.note.default(""),
  entries: z
    .array(
      z.object({
        accountId: wireFields.id,
        amountMinor: wireFields.minorUnits,
      }),
    )
    .min(1)
    .max(20),
  tagIds: z.array(wireFields.id).max(50).default([]),
});

export type RecurringRuleTemplate = z.infer<typeof recurringRuleTemplateSchema>;
