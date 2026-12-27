import { writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { AgentHarness } from "@tuja/agent-harness/types";

interface HarnessModule {
  harnesses: () => AgentHarness[] | Promise<AgentHarness[]>;
}

function isHarnessModule(value: unknown): value is HarnessModule {
  return (
    typeof value === "object" &&
    value !== null &&
    "harnesses" in value &&
    typeof value.harnesses === "function"
  );
}

const file = path.resolve("src/harnesses.ts");
const loaded: unknown = await import(pathToFileURL(file).href);
if (!isHarnessModule(loaded)) {
  throw new Error(`${file} does not export harnesses().`);
}
await writeFile(process.argv[2], JSON.stringify(await loaded.harnesses()));
process.exit(0);
