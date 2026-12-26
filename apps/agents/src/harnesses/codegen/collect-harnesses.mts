import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { AgentHarness } from "@tuja/agent-harness/types";

/** The apps with agents, in the order in which the console lists them. Each one also is a dev dependency of this app, so that a change to its agents rebuilds this app. */
const APPS = ["fund", "trip-planner"];

const HERE = import.meta.dirname;
const AGENTS_APP = path.resolve(HERE, "../../..");
const OUTPUT = path.join(AGENTS_APP, "src/_generated/harnesses.json");

const run = promisify(execFile);

/** The agents that the code of `app` defines. It runs in the folder of the app, because the app's code finds its files from there. */
async function harnessesOf(app: string, dir: string): Promise<AgentHarness[]> {
  const file = path.join(dir, `${app}.json`);
  await run(
    path.join(AGENTS_APP, "node_modules/.bin/tsx"),
    [
      "--import",
      path.join(HERE, "stub-server-only.mts"),
      path.join(HERE, "print-harnesses.mts"),
      file,
    ],
    { cwd: path.resolve(AGENTS_APP, "..", app) },
  );
  return JSON.parse(await readFile(file, "utf8")) as AgentHarness[];
}

/** Two parts with one key would share one value. */
function checkKeys({ id, ...harness }: AgentHarness): void {
  const keys = [...JSON.stringify(harness).matchAll(/"key":"([^"]+)"/g)].map(
    ([, key]) => key,
  );
  const twice = keys.find((key, index) => keys.indexOf(key) !== index);
  if (twice)
    throw new Error(`The agent ${id} has two parts with key ${twice}.`);
}

const dir = await mkdtemp(path.join(tmpdir(), "harnesses-"));
try {
  const all = (
    await Promise.all(APPS.map((app) => harnessesOf(app, dir)))
  ).flat();
  all.forEach(checkKeys);
  await mkdir(path.dirname(OUTPUT), { recursive: true });
  await writeFile(OUTPUT, `${JSON.stringify(all, null, 1)}\n`);
  console.log(`Collected ${String(all.length)} agents.`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
