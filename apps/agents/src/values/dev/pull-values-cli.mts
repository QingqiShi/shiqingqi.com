import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { readHarnessValues } from "@tuja/agent-harness/read-harness-values";
import type { HarnessValues } from "@tuja/agent-harness/types";
import harnesses from "#src/_generated/harnesses.json" with { type: "json" };
import { newPullDir, PULLED_FILE } from "./new-pull-dir.ts";

if (!process.env.AGENTS_APP_URL && !process.argv.includes("--seeded")) {
  throw new Error(
    "Set AGENTS_APP_URL and AGENTS_READ_SECRET to read the values that the user sees. Before the first deployment, --seeded reads those of the migrations instead.",
  );
}

const dir = newPullDir();
const pulled: Record<string, HarnessValues> = {};
for (const { id } of harnesses) {
  const values = await readHarnessValues(id);
  pulled[id] = values;
  for (const [key, value] of Object.entries(values)) {
    const file = path.join(dir, id, `${key}.md`);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, value);
  }
}
await writeFile(path.join(dir, PULLED_FILE), JSON.stringify(pulled, null, 1));
console.log(
  `Change the files <agent>/<key>.md in ${dir}, then run values:migration <name> ${dir}`,
);
