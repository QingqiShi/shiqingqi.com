import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { loadMigratedDataDir } from "@tuja/server-db/testing/load-migrated-data-dir";

const PACKAGE = path.resolve(import.meta.dirname, "..");
const MIGRATIONS = path.resolve(PACKAGE, "../../apps/agents/drizzle");
const OUTPUT = path.join(PACKAGE, "src/_generated/seeded-values.json");

const db = new PGlite({ loadDataDir: await loadMigratedDataDir(MIGRATIONS) });
const { rows } = await db.query<{
  agent_id: string;
  key: string;
  value: string;
}>(
  `select distinct on (agent_id, key) agent_id, key, value
   from harness_values order by agent_id, key, id desc`,
);
await db.close();

const agents: Record<string, Record<string, string>> = {};
for (const { agent_id, key, value } of rows) {
  (agents[agent_id] ??= {})[key] = value;
}
await mkdir(path.dirname(OUTPUT), { recursive: true });
// The scripts of several apps can run this at the same time, while another
// reads the file. A rename replaces the file in one step.
const temporary = `${OUTPUT}.${String(process.pid)}.tmp`;
await writeFile(temporary, `${JSON.stringify(agents, null, 1)}\n`);
await rename(temporary, OUTPUT);
