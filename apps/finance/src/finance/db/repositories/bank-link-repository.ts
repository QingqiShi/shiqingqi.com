import { and, eq, isNull, sql } from "drizzle-orm";
import { bankBalances, bankLinks, providerKeys } from "../schema.ts";
import { householdRows } from "./household-rows.ts";
import type { RepositoryScope, WriteScope } from "./types.ts";

export type BankLinkRecord = typeof bankLinks.$inferSelect;
type NewBankLink = Omit<
  typeof bankLinks.$inferInsert,
  "householdId" | "version" | "createdAt" | "updatedAt"
>;
export type BankLinkPatch = Partial<Omit<NewBankLink, "id">>;

const now = sql`now()`;

function lunchFlowProviderKeyOf(householdId: string) {
  return and(
    eq(providerKeys.householdId, householdId),
    eq(providerKeys.provider, "lunchflow"),
    isNull(providerKeys.deletedAt),
  );
}

const bankLinkRows = householdRows(bankLinks);

export const bankLinkRepository = {
  /** The Household's live Bank links. */
  async listLive(scope: RepositoryScope) {
    return scope.db
      .select()
      .from(bankLinks)
      .where(
        and(
          eq(bankLinks.householdId, scope.householdId),
          isNull(bankLinks.deletedAt),
        ),
      )
      .orderBy(bankLinks.createdAt);
  },

  findById: bankLinkRows.findById,

  /** The account's link, including a removed one: an account has at most one row. */
  async findByAccountId(scope: RepositoryScope, accountId: string) {
    const rows = await scope.db
      .select()
      .from(bankLinks)
      .where(
        and(
          eq(bankLinks.householdId, scope.householdId),
          eq(bankLinks.accountId, accountId),
        ),
      );
    return rows.at(0);
  },

  async findByProviderAccount(
    scope: RepositoryScope,
    providerKeyId: string,
    providerAccountId: string,
  ) {
    const rows = await scope.db
      .select()
      .from(bankLinks)
      .where(
        and(
          eq(bankLinks.householdId, scope.householdId),
          eq(bankLinks.providerKeyId, providerKeyId),
          eq(bankLinks.providerAccountId, providerAccountId),
        ),
      );
    return rows.at(0);
  },

  async insert(scope: WriteScope, row: NewBankLink) {
    await scope.db.insert(bankLinks).values({
      ...row,
      householdId: scope.householdId,
      version: scope.version,
    });
  },

  patch: (scope: WriteScope, id: string, fields: BankLinkPatch) =>
    bankLinkRows.patch(scope, id, fields),

  async recordBalance(
    scope: RepositoryScope,
    balance: {
      linkId: string;
      fetchedAt: Date;
      amountMinor: number;
      currency: string;
    },
  ) {
    await scope.db
      .insert(bankBalances)
      .values({ ...balance, householdId: scope.householdId })
      .onConflictDoNothing();
  },

  /** The Household's Lunch Flow provider key, created on first use. */
  async ensureProviderKey(scope: WriteScope, id: string) {
    const rows = await scope.db
      .select({ id: providerKeys.id })
      .from(providerKeys)
      .where(lunchFlowProviderKeyOf(scope.householdId));
    const existing = rows.at(0);
    if (existing) return existing.id;
    await scope.db.insert(providerKeys).values({
      id,
      householdId: scope.householdId,
      provider: "lunchflow",
      label: "Lunch Flow",
      version: scope.version,
    });
    return id;
  },

  /** The sealed credential of the Household's Lunch Flow provider key, when the owner has set one. */
  async findCredential(scope: RepositoryScope) {
    const rows = await scope.db
      .select({
        sealed: providerKeys.credential,
        lastFour: providerKeys.credentialLastFour,
        savedAt: providerKeys.credentialSavedAt,
      })
      .from(providerKeys)
      .where(lunchFlowProviderKeyOf(scope.householdId));
    const row = rows.at(0);
    if (!row?.sealed || row.lastFour === null || row.savedAt === null) {
      return undefined;
    }
    return { sealed: row.sealed, lastFour: row.lastFour, savedAt: row.savedAt };
  },

  /** Stores the credential on the Household's Lunch Flow provider key, which it creates on first use. */
  async saveCredential(
    scope: WriteScope,
    id: string,
    credential: { sealed: Uint8Array; lastFour: string; savedAt: Date },
  ) {
    const providerKeyId = await bankLinkRepository.ensureProviderKey(scope, id);
    await scope.db
      .update(providerKeys)
      .set({
        credential: credential.sealed,
        credentialLastFour: credential.lastFour,
        credentialSavedAt: credential.savedAt,
        version: scope.version,
        updatedAt: now,
      })
      .where(
        and(
          eq(providerKeys.householdId, scope.householdId),
          eq(providerKeys.id, providerKeyId),
        ),
      );
  },

  /** Clears the credential; the provider key and its Bank links stay. */
  async clearCredential(scope: WriteScope) {
    await scope.db
      .update(providerKeys)
      .set({
        credential: null,
        credentialLastFour: null,
        credentialSavedAt: null,
        version: scope.version,
        updatedAt: now,
      })
      .where(
        and(
          eq(providerKeys.householdId, scope.householdId),
          eq(providerKeys.provider, "lunchflow"),
        ),
      );
  },

  async findProviderKeyId(scope: RepositoryScope) {
    const rows = await scope.db
      .select({ id: providerKeys.id })
      .from(providerKeys)
      .where(lunchFlowProviderKeyOf(scope.householdId));
    return rows.at(0)?.id;
  },
};
