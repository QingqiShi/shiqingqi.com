import { readCliOptions } from "@tuja/dev-tools/read-cli-options";
import { LOCAL_DB_DIR } from "#src/db/dev/local-db-dir.ts";
import { liveSourceProvider } from "#src/research/live-source-provider.ts";
import { readScenarioMarker } from "#src/scenario/scenario-marker.ts";
import { appEnv } from "./platform-client.ts";
import { resetSandbox } from "./run-in-sandbox.ts";
import { runMeetingCli } from "./run-meeting-cli.ts";
import { teamFolders } from "./team-folders.ts";

function log(line: string): void {
  console.log(`[${new Date().toISOString().slice(11, 19)}] ${line}`);
}

async function main() {
  const values = readCliOptions({
    date: { type: "string" },
    seat: { type: "string" },
    prompt: { type: "string" },
    "base-url": { type: "string" },
    models: { type: "string" },
    "before-open": { type: "boolean" },
    "not-before": { type: "string" },
    "secret-file": { type: "string" },
  });
  const env = appEnv();
  if (
    env.FUND_DATABASE_URL === undefined &&
    readScenarioMarker(LOCAL_DB_DIR) !== null
  ) {
    throw new Error(
      "The local database is a scenario's, with made-up prices. Run its meeting with `pnpm fund:scenario meeting`, or delete .fund-db and start `pnpm dev` again for a real meeting.",
    );
  }
  await runMeetingCli({
    values,
    env,
    folders: teamFolders(env, values["base-url"]),
    research: liveSourceProvider({
      secUserAgent: env.FUND_SEC_USER_AGENT || undefined,
    }),
    log,
  });
}

/** Runs the team's day against the platform of `pnpm dev`, as `fund:meeting` does. */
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
