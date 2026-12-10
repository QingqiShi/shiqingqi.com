import { isCronAuthorised } from "@tuja/server-auth/is-cron-authorised";
import { listUserIds } from "../db/list-user-ids.ts";
import { scopeTo } from "../db/scope-to.ts";
import type { AssistantDb, UserScope } from "../db/types.ts";
import { assistantJson } from "./assistant-json.ts";

export interface UserCronDependencies {
  isConfigured: () => boolean;
  /** The owner of the tables. The handler lists the users through it and runs each one's work as that user. */
  getDb: () => AssistantDb;
  /** Defaults to `CRON_SECRET`. */
  getCronSecret?: () => string | undefined;
  now: () => Date;
  /** Picks the user a run starts with. Defaults to `Math.random`. */
  random?: () => number;
}

interface UserCronJob<Totals> {
  /** The totals before the first user. */
  start: (userIds: readonly string[]) => Totals;
  /**
   * The work for one user. It runs outside a transaction, so that it can
   * wait on the network.
   * `endsAt` is the time, in epoch milliseconds, after which it starts no new
   * work. It is an equal share of the time left, divided among the users not
   * done yet.
   */
  runUser: (input: {
    scope: UserScope;
    now: Date;
    totals: Totals;
    endsAt: number;
  }) => Promise<void>;
  /** When set, the run starts no user after this many milliseconds. */
  budgetMs?: number;
  /** When set, it records a user's failure and the run goes on. Without it, the first failure stops the run. */
  onUserError?: (error: unknown, userId: string, totals: Totals) => void;
}

/** The users from a random one on, so that no user always goes last. */
function rotate(userIds: readonly string[], random: () => number) {
  const start = Math.floor(random() * userIds.length) % (userIds.length || 1);
  return [...userIds.slice(start), ...userIds.slice(0, start)];
}

/**
 * A Vercel Cron handler that runs `job` for every user and responds with its
 * totals. Each user gets an equal share of the time left, and each run starts
 * with a random user, so a user with a lot of work cannot starve the others.
 * It answers 401 without the cron secret and 503 without a database.
 */
export function makeUserCronHandler<Totals>(
  dependencies: UserCronDependencies,
  job: UserCronJob<Totals>,
) {
  const getCronSecret =
    dependencies.getCronSecret ?? (() => process.env.CRON_SECRET);
  return async function GET(request: Request) {
    if (!isCronAuthorised(request, getCronSecret())) {
      return assistantJson({ error: "unauthorised" }, { status: 401 });
    }
    if (!dependencies.isConfigured()) {
      return assistantJson({ error: "not-configured" }, { status: 503 });
    }
    const db = dependencies.getDb();
    const now = dependencies.now();
    const endsAt =
      job.budgetMs === undefined ? Infinity : now.getTime() + job.budgetMs;
    const userIds = rotate(
      await listUserIds(db),
      dependencies.random ?? Math.random,
    );
    const totals = job.start(userIds);
    for (const [index, userId] of userIds.entries()) {
      const current = dependencies.now().getTime();
      if (current >= endsAt) break;
      const userEndsAt =
        current + (endsAt - current) / (userIds.length - index);
      try {
        await job.runUser({
          scope: scopeTo(db, userId),
          now,
          totals,
          endsAt: userEndsAt,
        });
      } catch (error) {
        if (!job.onUserError) throw error;
        job.onUserError(error, userId, totals);
      }
    }
    return assistantJson(totals);
  };
}
