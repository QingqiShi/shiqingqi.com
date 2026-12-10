import { readCliOptions } from "@tuja/dev-tools/read-cli-options";
import { LOCAL_DB_DIR } from "#src/db/dev/local-db-dir.ts";
import { liveSourceProvider } from "#src/research/live-source-provider.ts";
import { readScenarioMarker } from "#src/scenario/scenario-marker.ts";
import { resetSandbox } from "./run-in-sandbox.ts";
import { runRunnerProcess } from "./run-runner-process.ts";
import { appEnv } from "./server-client.ts";
import { teamFolders } from "./team-folders.ts";

function log(line: string): void {
  console.log(`[${new Date().toISOString().slice(11, 19)}] ${line}`);
}

async function main() {
  const values = readCliOptions({
    agent: { type: "string" },
    prompt: { type: "string" },
    "base-url": { type: "string" },
    models: { type: "string" },
    "scheduled-for": { type: "string" },
    "secret-file": { type: "string" },
    "on-request": { type: "boolean" },
  });
  const env = appEnv();
  if (
    env.FUND_DATABASE_URL === undefined &&
    readScenarioMarker(LOCAL_DB_DIR) !== null
  ) {
    throw new Error(
      "The local database was built from a scenario and holds made-up prices. Run its team session with `pnpm fund:scenario runner`. For a real team session, delete .fund-db and start `pnpm dev` again.",
    );
  }
  await runRunnerProcess({
    values,
    env,
    folders: teamFolders(env, values["base-url"]),
    research: liveSourceProvider({
      secUserAgent: env.FUND_SEC_USER_AGENT || undefined,
    }),
    log,
  });
}

/** Runs the team's day against the `pnpm dev` server, the way `fund:runner` does. */
export function teamCli(): void {
  main()
    .catch((error: unknown) => {
      log(
        `FAILED: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`,
      );
      process.exitCode = 1;
    })
    .finally(() => resetSandbox());
}
