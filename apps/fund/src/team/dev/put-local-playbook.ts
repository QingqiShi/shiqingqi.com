import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { APP_DIR } from "#src/research/research-dir.ts";
import { appEnv } from "../server-client.ts";

/**
 * Adds the file as the playbook of the local fund of `pnpm dev`, before the
 * fund's first day. Returns false when the fund already has a playbook.
 */
export function putLocalPlaybook(file: string): boolean {
  if (appEnv().FUND_DATABASE_URL !== undefined) {
    throw new Error(
      "FUND_DATABASE_URL is set. This tool only puts a playbook into the local fund of `pnpm dev`.",
    );
  }
  try {
    execFileSync(
      "pnpm",
      ["exec", "tsx", "src/db/dev/local-file-cli.ts", "playbook.md", file],
      {
        cwd: APP_DIR,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    return true;
  } catch (error) {
    const said =
      error instanceof Error && "stderr" in error ? String(error.stderr) : "";
    if (said.includes("The local fund has this file already")) return false;
    throw new Error(
      `The playbook did not reach the local fund: ${said.trim().slice(0, 500)}`,
      { cause: error },
    );
  }
}

/** Puts a made-up playbook into the local fund, for the scripted agents. The real one is the user's and is not in the repository. */
export function putScriptedPlaybook(): void {
  const file = path.join(
    mkdtempSync(path.join(tmpdir(), "scripted-playbook-")),
    "playbook.md",
  );
  writeFileSync(
    file,
    "# Playbook\n\nA made-up playbook for the scripted agents.\n",
  );
  putLocalPlaybook(file);
}
