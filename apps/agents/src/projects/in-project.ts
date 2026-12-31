import { runTransaction } from "@tuja/server-db/run-transaction";
import { sql } from "drizzle-orm";
import type { AgentsDb } from "#src/db/types.ts";

class Scope {
  readonly tx: AgentsDb;
  /** A private field, so that an object that did not come from `inProject` fails the type check. */
  readonly #projectId: string;

  constructor(tx: AgentsDb, projectId: string) {
    this.tx = tx;
    this.#projectId = projectId;
  }

  get projectId(): string {
    return this.#projectId;
  }
}

class ChangeScope extends Scope {
  readonly #isLocked = true;

  get isLocked(): boolean {
    return this.#isLocked;
  }
}

/** A transaction that sees the rows of one project. Only `inProject` and `changeProject` make one. */
export type ProjectScope = Scope;

/** A transaction that can change the rows of one project. Only `changeProject` makes one. */
export type ProjectChangeScope = ChangeScope;

async function enterProject(tx: AgentsDb, projectId: string) {
  await tx.execute(
    sql`select set_config('role', 'agents_app', true), set_config('agents.project_id', ${projectId}, true)`,
  );
}

/**
 * Runs queries as `agents_app`, the role that row-level security limits to
 * the rows of the project. The role and the `agents.project_id` setting end
 * with the transaction, so they never reach another request on a pooled
 * connection. Row-level security is the second guard: each query also names
 * the project.
 */
export function inProject<T>(
  db: AgentsDb,
  projectId: string,
  run: (scope: ProjectScope) => Promise<T>,
): Promise<T> {
  return runTransaction(db, async (tx) => {
    await enterProject(tx, projectId);
    return run(new Scope(tx, projectId));
  });
}

/**
 * Like `inProject`, for work that changes rows. The changes of one project run
 * one after another, because each of them first reads what the project has:
 * the space that is left, or the values that an agent still needs.
 */
export function changeProject<T>(
  db: AgentsDb,
  projectId: string,
  run: (scope: ProjectChangeScope) => Promise<T>,
): Promise<T> {
  return runTransaction(db, async (tx) => {
    await enterProject(tx, projectId);
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${projectId}, 0))`,
    );
    return run(new ChangeScope(tx, projectId));
  });
}
