import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { isIP } from "node:net";
import path from "node:path";
import {
  SandboxManager,
  type NetworkHostPattern,
  type SandboxRuntimeConfig,
} from "@anthropic-ai/sandbox-runtime";
import {
  PLAYBOOK_PATH,
  RISK_POLICY_PATH,
  THESIS_PATH,
} from "#src/fund/files/check-file-path.ts";
import type { TeamAgent } from "./roster.ts";
import {
  REPO_DIR,
  agentPrivateDir,
  agentWorkspaceDir,
  type TeamFolders,
} from "./team-folders.ts";

/** The only variables a sandboxed command starts with, besides HOME and TMPDIR. */
export const SANDBOX_PATH =
  "/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin";

const LOCAL_HOSTS = /^(localhost|.*\.localhost|.*\.local|0\.0\.0\.0)$/i;

/** True for a loopback, private, link-local or unspecified IP literal. */
function isLocalAddress(host: string): boolean {
  const bare = host.replace(/^\[|\]$/g, "").toLowerCase();
  const version = isIP(bare);
  if (version === 4) {
    const [a, b] = bare.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  if (version === 6) {
    return (
      bare === "::" ||
      bare === "::1" ||
      bare.startsWith("fc") ||
      bare.startsWith("fd") ||
      bare.startsWith("fe80") ||
      bare.startsWith("::ffff:")
    );
  }
  return false;
}

/**
 * The network is open to the internet. The local machine and the local
 * network are closed, because the server and its database listen there.
 */
export function allowHost({ host }: NetworkHostPattern): Promise<boolean> {
  return Promise.resolve(!LOCAL_HOSTS.test(host) && !isLocalAddress(host));
}

/** What no command in the sandbox reads, the host's own commands included. */
function deniedReads(folders: TeamFolders): string[] {
  return [
    "~/",
    REPO_DIR,
    folders.private,
    folders.workspace,
    folders.agents,
    folders.agentHome,
    "/private/tmp",
    "/private/var/folders",
    ...folders.hidden,
  ];
}

const DENIED_WRITES = ["/tmp/claude", "/private/tmp/claude"];

/** The TMPDIR of an agent's commands, inside its workspace, which is also their HOME. */
const AGENT_TMP = ".tmp";

/** The agent whose commands run, as the sandbox needs it. */
export interface SandboxAgent {
  id: string;
  role: TeamAgent["role"];
}

/** The fixed files of the team's folder and the one role that writes each. */
const FIXED_FILES: readonly [string, TeamAgent["role"]][] = [
  [THESIS_PATH, "pm"],
  [PLAYBOOK_PATH, "pm"],
  [RISK_POLICY_PATH, "risk"],
];

/** False for a fixed file of the team's folder that the role's commands may not write. */
export function roleWrites(role: TeamAgent["role"], file: string): boolean {
  return FIXED_FILES.every(
    ([fixed, writer]) => fixed !== file || writer === role,
  );
}

/**
 * The filesystem rules of one agent's commands: read anything but the home
 * folder, the program, the temporary folders of this machine (they hold
 * copies of the program's files) and the other agents' folders; write the
 * agent's own folder, its workspace and the team's files, but not a fixed
 * file of another role.
 */
export function agentFilesystem(
  folders: TeamFolders,
  agent: SandboxAgent,
): SandboxRuntimeConfig["filesystem"] {
  const own = agentPrivateDir(folders, agent.id);
  const workspace = agentWorkspaceDir(folders, agent.id);
  return {
    denyRead: deniedReads(folders),
    allowRead: [own, workspace],
    allowWrite: [own, workspace, folders.files],
    denyWrite: [
      ...DENIED_WRITES,
      ...FIXED_FILES.filter(([, role]) => role !== agent.role).map(([file]) =>
        path.join(folders.files, file),
      ),
    ],
  };
}

/**
 * The filesystem rules of the host's own commands on the team's files: they
 * read what an agent reads and nothing more, so a link that an agent puts in
 * the folder reaches only what an agent reaches anyway.
 */
export function hostFilesystem(
  folders: TeamFolders,
  { write }: { write: boolean },
): SandboxRuntimeConfig["filesystem"] {
  return {
    denyRead: deniedReads(folders),
    allowRead: [],
    allowWrite: write ? [folders.files] : [],
    denyWrite: DENIED_WRITES,
  };
}

/**
 * The filesystem rules of the host's own commands on one agent's own folder:
 * they read what that agent reads, and write only its own folder, so a link
 * that the agent puts there reaches only what the agent reaches anyway.
 */
export function ownFolderFilesystem(
  folders: TeamFolders,
  agent: SandboxAgent,
  { write }: { write: boolean },
): SandboxRuntimeConfig["filesystem"] {
  const own = agentPrivateDir(folders, agent.id);
  return {
    denyRead: deniedReads(folders),
    allowRead: [own],
    allowWrite: write ? [own] : [],
    denyWrite: DENIED_WRITES,
  };
}

let ready: Promise<void> | undefined;

function initialize(folders: TeamFolders): Promise<void> {
  // The sandbox library copies these host variables into each command's
  // TMPDIR. Remove them so that no host path goes into a command.
  Reflect.deleteProperty(process.env, "CLAUDE_CODE_TMPDIR");
  Reflect.deleteProperty(process.env, "CLAUDE_TMPDIR");
  ready ??= SandboxManager.initialize(
    {
      network: { allowedDomains: [], deniedDomains: [] },
      filesystem: {
        denyRead: ["~/", REPO_DIR, folders.root],
        allowWrite: [],
        denyWrite: [],
      },
    },
    allowHost,
  );
  return ready;
}

export async function resetSandbox(): Promise<void> {
  if (ready === undefined) return;
  ready = undefined;
  await SandboxManager.reset();
}

function quote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

export interface SandboxRun {
  exitCode: number | null;
  timedOut: boolean;
  output: string;
  truncated: boolean;
}

interface Spawned {
  exitCode: number | null;
  timedOut: boolean;
  started: boolean;
}

/** Runs a command that the sandbox library wrapped, with only PATH, LANG and HOME. */
function spawnWrapped(
  wrapped: string,
  {
    cwd,
    home,
    stdin,
    timeoutMs,
    onStdout,
    onStderr,
  }: {
    cwd: string;
    home: string;
    stdin?: string;
    timeoutMs?: number;
    onStdout: (chunk: Buffer) => void;
    onStderr: (chunk: Buffer) => void;
  },
): Promise<Spawned> {
  return new Promise((resolve) => {
    const child = spawn(
      "/usr/bin/env",
      [
        "-i",
        `PATH=${SANDBOX_PATH}`,
        "LANG=en_US.UTF-8",
        `HOME=${home}`,
        "/bin/bash",
        "-c",
        wrapped,
      ],
      { cwd, detached: true, stdio: ["pipe", "pipe", "pipe"] },
    );
    child.stdout.on("data", onStdout);
    child.stderr.on("data", onStderr);
    child.stdin.on("error", () => {});
    child.stdin.end(stdin ?? "");
    let timedOut = false;
    const timer =
      timeoutMs === undefined
        ? undefined
        : setTimeout(() => {
            timedOut = true;
            if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
          }, timeoutMs);
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode, timedOut, started: true });
    });
    child.on("error", () => {
      clearTimeout(timer);
      resolve({ exitCode: null, timedOut, started: false });
    });
  });
}

function wrap(
  script: string,
  filesystem: SandboxRuntimeConfig["filesystem"],
): Promise<string> {
  // The sandbox library sets JAVA_TOOL_OPTIONS to a file of the program,
  // which the sandbox cannot read anyway. Remove it so that no path of the
  // program shows in the environment.
  return SandboxManager.wrapWithSandbox(
    `unset JAVA_TOOL_OPTIONS\n${script}`,
    "bash",
    { filesystem },
    undefined,
    { commandId: randomBytes(16).toString("base64url") },
  );
}

/**
 * Runs `command` with bash in the sandbox of `agent`, in its workspace,
 * with a clean environment: no secret and nothing of the host's variables.
 */
export async function runInSandbox(
  folders: TeamFolders,
  agent: SandboxAgent,
  command: string,
  {
    stdin,
    timeoutMs,
    maxOutput = 60_000,
  }: { stdin?: string; timeoutMs?: number; maxOutput?: number } = {},
): Promise<SandboxRun> {
  await initialize(folders);
  const home = agentWorkspaceDir(folders, agent.id);
  const tmp = path.join(home, AGENT_TMP);
  const wrapped = await wrap(
    [
      `export HOME=${quote(home)} TMPDIR=${quote(tmp)}`,
      // pip checks certificates with the system's trust service by default,
      // which the sandbox closes because a command could leak data through
      // it. Its own bundle of certificates works, so pip can install.
      "export PIP_USE_DEPRECATED=legacy-certs",
      `mkdir -p "$HOME" "$TMPDIR"`,
      `cd ${quote(home)} || exit 1`,
      command,
    ].join("\n"),
    agentFilesystem(folders, agent),
  );
  let output = "";
  let truncated = false;
  const take = (chunk: Buffer) => {
    if (output.length >= maxOutput) {
      truncated = true;
      return;
    }
    output += chunk.toString("utf8");
    if (output.length > maxOutput) {
      output = output.slice(0, maxOutput);
      truncated = true;
    }
  };
  const run = await spawnWrapped(wrapped, {
    cwd: home,
    home,
    stdin,
    timeoutMs,
    onStdout: take,
    onStderr: take,
  });
  return run.started
    ? { exitCode: run.exitCode, timedOut: run.timedOut, output, truncated }
    : {
        exitCode: null,
        timedOut: run.timedOut,
        output: "The command could not start.",
        truncated: false,
      };
}

export interface HostRun {
  exitCode: number | null;
  timedOut: boolean;
  stdout: Buffer;
  stderr: string;
}

/**
 * Runs a Python script of the host in the sandbox of `hostFilesystem`, or
 * of `ownFolderFilesystem` with `as`, from the team's root, with `args`
 * after it. The output is kept whole, as bytes.
 */
export async function runHostScript(
  folders: TeamFolders,
  script: string,
  {
    args = [],
    stdin,
    write = false,
    as,
    timeoutMs = 120_000,
  }: {
    args?: readonly string[];
    stdin?: string;
    write?: boolean;
    /** The agent whose own folder the script works on. */
    as?: SandboxAgent;
    timeoutMs?: number;
  } = {},
): Promise<HostRun> {
  await initialize(folders);
  const wrapped = await wrap(
    [
      `cd ${quote(folders.root)} || exit 1`,
      ["python3", "-I", "-B", "-c", script, ...args].map(quote).join(" "),
    ].join("\n"),
    as === undefined
      ? hostFilesystem(folders, { write })
      : ownFolderFilesystem(folders, as, { write }),
  );
  const stdout: Buffer[] = [];
  const stderr: Buffer[] = [];
  const run = await spawnWrapped(wrapped, {
    cwd: folders.root,
    home: folders.root,
    stdin,
    timeoutMs,
    onStdout: (chunk) => stdout.push(chunk),
    onStderr: (chunk) => stderr.push(chunk),
  });
  return {
    exitCode: run.started ? run.exitCode : null,
    timedOut: run.timedOut,
    stdout: Buffer.concat(stdout),
    stderr: Buffer.concat(stderr).toString("utf8").slice(0, 2_000),
  };
}
