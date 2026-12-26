import { execFileSync } from "node:child_process";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { AGENTS_MIGRATIONS_FOLDER } from "#src/db/agents-migrations-folder.ts";
import { PULLED_FILE } from "./new-pull-dir.ts";

const [name, dir] = process.argv.slice(2);
if (!name || !dir) {
  throw new Error("Usage: values:migration <name> <the folder of values:pull>");
}

const pulled = z
  .record(z.string(), z.record(z.string(), z.string()).optional())
  .parse(JSON.parse(await readFile(path.join(dir, PULLED_FILE), "utf8")));

/** A text as a Postgres string that a person can read in the migration. */
function quoted(text: string): string {
  if (text.includes("$text$") || text.includes("statement-breakpoint")) {
    throw new Error("A value holds a word that ends a statement.");
  }
  return `$text$${text}$text$`;
}

const rows: string[] = [];
const changed: string[] = [];
const files = await readdir(dir, { recursive: true });
for (const file of files.filter((each) => each.endsWith(".md")).sort()) {
  const [agentId, ...parts] = file.slice(0, -".md".length).split(path.sep);
  const key = parts.join("/");
  const value = await readFile(path.join(dir, file), "utf8");
  if (pulled[agentId]?.[key] === value) continue;
  rows.push(`(${[agentId, key, value].map(quoted).join(", ")})`);
  changed.push(`${agentId} ${key}`);
}
if (rows.length === 0) throw new Error("No value differs from the pulled one.");

const before = new Set(await readdir(AGENTS_MIGRATIONS_FOLDER));
execFileSync(
  "pnpm",
  ["exec", "drizzle-kit", "generate", "--custom", "--name", name],
  { stdio: ["ignore", "ignore", "inherit"] },
);
const migration = (await readdir(AGENTS_MIGRATIONS_FOLDER)).find(
  (each) => each.endsWith(".sql") && !before.has(each),
);
if (migration === undefined) throw new Error("drizzle-kit made no migration.");
await writeFile(
  path.join(AGENTS_MIGRATIONS_FOLDER, migration),
  `INSERT INTO "harness_values" ("agent_id", "key", "value") VALUES\n${rows.join(",\n")};\n`,
);
execFileSync("pnpm", ["codegen:harnesses"], { stdio: "inherit" });
console.log(`${migration} changes:\n${changed.join("\n")}`);
