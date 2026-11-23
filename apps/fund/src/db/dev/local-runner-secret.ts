import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Each worktree has its own, in a file that git ignores. */
export const LOCAL_RUNNER_SECRET_FILE = path.resolve(
  import.meta.dirname,
  "../../../.fund-runner-secret",
);

/** The runner secret that `pnpm dev` of this worktree makes; it makes one the first time. */
export function localRunnerSecret(): { secret: string; created: boolean } {
  if (existsSync(LOCAL_RUNNER_SECRET_FILE)) {
    const secret = readFileSync(LOCAL_RUNNER_SECRET_FILE, "utf8").trim();
    if (secret !== "") return { secret, created: false };
  }
  const secret = randomBytes(32).toString("base64url");
  writeFileSync(LOCAL_RUNNER_SECRET_FILE, `${secret}\n`, { mode: 0o600 });
  return { secret, created: true };
}
