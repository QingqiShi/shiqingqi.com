import path from "node:path";
import { readNextDevEnv } from "@tuja/dev-tools/read-next-dev-env";
import {
  LOCAL_RUNNER_SECRET_FILE,
  localRunnerSecret,
} from "./local-runner-secret.ts";
import { worktreePort } from "./open-local-db.ts";

const APP_DIR = path.resolve(import.meta.dirname, "../../..");
const APP_PORT_OFFSET = 500;

/**
 * Prints how a program on this machine calls the runner interface of this
 * worktree's `pnpm dev`: the base URL and the bearer secret.
 */
function main() {
  const devEnv = readNextDevEnv(APP_DIR);
  const baseUrl = `http://localhost:${String(worktreePort(APP_PORT_OFFSET))}`;
  console.log(`Base URL: ${baseUrl}`);
  console.log(
    "Call: POST <base URL>/api/runner/<tool>, with the headers Authorization: Bearer <secret>, x-fund-agent: <agent id> and, in a team session, x-fund-team-session: <team session id>.",
  );
  if (devEnv.FUND_RUNNER_SECRET) {
    console.log(
      "FUND_RUNNER_SECRET is set in the shell or in the env files of apps/fund, and `pnpm dev` uses that value. Give the runner the same value.",
    );
    return;
  }
  if (devEnv.FUND_DATABASE_URL !== undefined) {
    console.log(
      "FUND_DATABASE_URL is set, so `pnpm dev` does not give the server a local runner secret, and the interface answers 503. Set FUND_RUNNER_SECRET in apps/fund/.env.local to use it.",
    );
    return;
  }
  const { secret, created } = localRunnerSecret();
  console.log(`FUND_RUNNER_SECRET=${secret}`);
  console.log(`(from ${LOCAL_RUNNER_SECRET_FILE}, which git ignores)`);
  if (created) {
    console.log(
      "The secret is new: restart `pnpm dev` in apps/fund if it already runs, so that the server gets it.",
    );
  }
}

main();
