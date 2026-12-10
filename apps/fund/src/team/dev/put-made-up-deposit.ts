import { execFileSync } from "node:child_process";
import { APP_DIR } from "#src/research/research-dir.ts";
import { appEnv } from "../server-client.ts";

/**
 * Adds a made-up starting deposit to the local fund of `pnpm dev`, before
 * the first team session of a made-up past. The deposit is USD 25,000
 * (20,000 GBP at a rate of 1.25), dated `date`. Returns the line that says
 * what the fund holds.
 */
export function putMadeUpDeposit(date: string): string {
  if (appEnv().FUND_DATABASE_URL !== undefined) {
    throw new Error(
      "FUND_DATABASE_URL is set. This tool only puts a deposit into the local fund of `pnpm dev`.",
    );
  }
  try {
    return execFileSync(
      "pnpm",
      [
        "exec",
        "tsx",
        "src/db/dev/local-deposit-cli.ts",
        "--date",
        date,
        "--usd",
        "25000",
        "--gbp",
        "20000",
        "--rate",
        "1.25",
      ],
      {
        cwd: APP_DIR,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      },
    ).trim();
  } catch (error) {
    const said =
      error instanceof Error && "stderr" in error ? String(error.stderr) : "";
    throw new Error(
      `The deposit did not reach the local fund: ${said.trim().slice(0, 500)}`,
      { cause: error },
    );
  }
}
