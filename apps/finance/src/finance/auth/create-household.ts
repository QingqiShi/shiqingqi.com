import { randomUUID } from "node:crypto";
import type { RepositoryScope } from "#src/finance/db/repositories/types.ts";
import {
  accountGroups,
  categories,
  households,
  members,
} from "#src/finance/db/schema.ts";
import { DEFAULT_HOUSEHOLD_TIME_ZONE } from "#src/finance/domain/dates/default-household-time-zone.ts";

interface CreateHouseholdMember {
  id?: string;
  name: string;
  role: "owner" | "member";
  userId?: string;
}

interface CreateHouseholdInput {
  name: string;
  baseCurrency?: string;
  timezone?: string;
  members: CreateHouseholdMember[];
  /** In display order. */
  groups?: readonly { name: string; side: "asset" | "liability" }[];
}

interface CreatedHousehold {
  /** In the same order as `input.members`. */
  memberIds: string[];
  uncategorised: { expense: string; income: string };
}

const INITIAL_CLOCK = 1;

/**
 * Creates the Household of `scope` with its members, its `groups`, and the
 * system "Uncategorised" expense and income categories. Sign-up and the
 * importer both call it, inside `withHousehold` for the new Household's id.
 */
export async function createHousehold(
  { db, householdId }: RepositoryScope,
  input: CreateHouseholdInput,
): Promise<CreatedHousehold> {
  const memberRows = input.members.map((member) => ({
    id: member.id ?? randomUUID(),
    householdId,
    userId: member.userId ?? null,
    name: member.name,
    role: member.role,
    version: INITIAL_CLOCK,
  }));
  const uncategorised = { expense: randomUUID(), income: randomUUID() };

  await db.insert(households).values({
    id: householdId,
    name: input.name,
    baseCurrency: input.baseCurrency ?? "GBP",
    timezone: input.timezone ?? DEFAULT_HOUSEHOLD_TIME_ZONE,
    clock: INITIAL_CLOCK,
  });
  if (memberRows.length > 0) {
    await db.insert(members).values(memberRows);
  }
  await db.insert(categories).values(
    (["expense", "income"] as const).map((kind) => ({
      id: uncategorised[kind],
      householdId,
      kind,
      name: "Uncategorised",
      isSystem: true,
      version: INITIAL_CLOCK,
    })),
  );
  if (input.groups && input.groups.length > 0) {
    await db.insert(accountGroups).values(
      input.groups.map((group, position) => ({
        id: randomUUID(),
        householdId,
        name: group.name,
        side: group.side,
        position,
        version: INITIAL_CLOCK,
      })),
    );
  }

  return { memberIds: memberRows.map((row) => row.id), uncategorised };
}
