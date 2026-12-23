import { runTransaction } from "@tuja/server-db/run-transaction";
import type { FundDb } from "#src/db/types.ts";

class Undone extends Error {}

/** Runs `write`, takes back everything that it wrote, and returns what it returned. So a draft passes every check that a saved text passes. */
export async function writtenThenUndone<T>(
  db: FundDb,
  write: (db: FundDb) => Promise<T>,
): Promise<T> {
  const written: T[] = [];
  try {
    await runTransaction(db, async (tx) => {
      written.push(await write(tx));
      throw new Undone();
    });
  } catch (error) {
    if (!(error instanceof Undone)) throw error;
  }
  return written[0];
}
