import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { z } from "zod";

const ownerAccountSchema = z.looseObject({
  accountUuid: z.string(),
  organizationUuid: z.string(),
  billingType: z.string(),
  accountCreatedAt: z.string(),
  subscriptionCreatedAt: z.string(),
  ccOnboardingFlags: z.record(z.string(), z.unknown()),
  emailAddress: z.string().optional(),
  displayName: z.string().optional(),
  fullName: z.string().optional(),
  organizationName: z.string().optional(),
});

/** The account fields that say nothing about the person. */
const NEUTRAL_FIELDS = [
  "accountUuid",
  "organizationUuid",
  "billingType",
  "accountCreatedAt",
  "subscriptionCreatedAt",
  "ccOnboardingFlags",
  "hasExtraUsageEnabled",
  "planDisplayName",
  "seatTier",
  "singleSeatTeam",
  "claudeCodeTrialEndsAt",
  "claudeCodeTrialDurationDays",
] as const;

/** The subscription login's account settings cannot be read, or lack a field the runner needs. */
export class AccountSettingsError extends Error {
  constructor() {
    super(
      "The subscription login's account settings cannot be read or lack a field the runner needs. Sign in to Claude Code again, then rerun.",
    );
  }
}

function readOwnerAccount(): z.infer<typeof ownerAccountSchema> {
  const file = path.join(homedir(), ".claude.json");
  // A parse error quotes the file, which holds the email address: the
  // error says only that the settings cannot be read.
  let settings: unknown;
  try {
    settings = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new AccountSettingsError();
  }
  const parsed = z
    .object({ oauthAccount: ownerAccountSchema })
    .safeParse(settings);
  if (!parsed.success) throw new AccountSettingsError();
  return parsed.data.oauthAccount;
}

let cached: z.infer<typeof ownerAccountSchema> | undefined;
function ownerAccount() {
  cached ??= readOwnerAccount();
  return cached;
}

/**
 * The shortest account value worth a search: a shorter one, such as a
 * two-letter display name, shows by chance in the signatures and encoded
 * data of every transcript.
 */
const SHORTEST_TRACE = 6;

/** The account's own words about the person: its email address and names. */
export function ownerAccountTraces(): string[] {
  const account = ownerAccount();
  return [
    account.emailAddress,
    account.displayName,
    account.fullName,
    account.organizationName,
  ].filter(
    (value): value is string =>
      value !== undefined && value.length >= SHORTEST_TRACE,
  );
}

/**
 * Writes the account settings of the agent processes' home folder before a
 * run. Without them, the agent process fetches the account's profile at
 * start and gives its email address to the model. With the neutral fields
 * and a fresh fetch time, it skips the fetch for a day.
 */
// The agent process also writes the email address into these settings
// after each start, so the next process would give it to the model. The
// settings file and its folder are read-only while the agents run, so that
// this write fails.
export function seedAgentConfig(agentHome: string): void {
  const account = ownerAccount();
  const file = path.join(agentHome, ".claude.json");
  chmodSync(agentHome, 0o700);
  if (existsSync(file)) chmodSync(file, 0o600);
  const text = existsSync(file) ? readFileSync(file, "utf8") : "{}";
  const current: Record<string, unknown> = ownerAccountTraces().some((trace) =>
    text.includes(trace),
  )
    ? {}
    : z.record(z.string(), z.unknown()).parse(JSON.parse(text));
  const neutral: Record<string, unknown> = { profileFetchedAt: Date.now() };
  for (const field of NEUTRAL_FIELDS) {
    if (field in account) neutral[field] = account[field];
  }
  writeFileSync(
    file,
    `${JSON.stringify({ ...current, oauthAccount: neutral }, null, 2)}\n`,
    { mode: 0o600 },
  );
  chmodSync(file, 0o400);
  chmodSync(agentHome, 0o500);
}
