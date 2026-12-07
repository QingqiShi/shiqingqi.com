import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { Writable } from "node:stream";
import type {
  SpawnedProcess,
  SpawnOptions,
} from "@anthropic-ai/claude-agent-sdk";

/** The long-lived subscription token of `claude setup-token`, when the owner saved one. */
export const CLAUDE_TOKEN_FILE = path.join(
  homedir(),
  ".config/paper-fund/claude-oauth-token",
);

const TOKEN_FD = 3;

export function readClaudeToken(
  file: string = CLAUDE_TOKEN_FILE,
): string | undefined {
  if (!existsSync(file)) return undefined;
  const token = readFileSync(file, "utf8").trim();
  return token === "" ? undefined : token;
}

/**
 * Starts each agent process with `token` written to a pipe on its file
 * descriptor 3, never in its environment: a seat's sandbox can read the
 * environment that any process of this user started with. The SDK reads
 * no stderr of a process it did not start, so `onStderr` gets it.
 */
export function spawnWithToken(
  token: string,
  onStderr: (text: string) => void,
): (options: SpawnOptions) => SpawnedProcess {
  return ({ command, args, cwd, env, signal }) => {
    const assignments = Object.entries(env).flatMap(([name, value]) =>
      value === undefined ? [] : [`${name}=${value}`],
    );
    const child: ChildProcess = spawn(
      "/usr/bin/env",
      [
        "-i",
        ...assignments,
        `CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR=${String(TOKEN_FD)}`,
        command,
        ...args,
      ],
      { cwd, signal, stdio: ["pipe", "pipe", "pipe", "pipe"] },
    );
    const { stdin, stdout, stderr } = child;
    const pipe = child.stdio[TOKEN_FD];
    if (
      stdin === null ||
      stdout === null ||
      stderr === null ||
      !(pipe instanceof Writable)
    ) {
      child.kill("SIGKILL");
      throw new Error("The agent process started without its pipes.");
    }
    stderr.setEncoding("utf8");
    stderr.on("data", onStderr);
    pipe.on("error", () => {});
    pipe.end(token);
    return Object.assign(child, { stdin, stdout });
  };
}
