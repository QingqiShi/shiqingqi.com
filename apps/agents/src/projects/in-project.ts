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

/** A transaction that reads and writes the rows of one project. Only `inProject` makes one. */
export type ProjectScope = Scope;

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
    await tx.execute(
      sql`select set_config('role', 'agents_app', true), set_config('agents.project_id', ${projectId}, true)`,
    );
    return run(new Scope(tx, projectId));
  });
}
