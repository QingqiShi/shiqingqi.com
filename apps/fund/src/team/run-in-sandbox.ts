import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, realpathSync } from "node:fs";
import { isIP } from "node:net";
import path from "node:path";
import {
  SandboxManager,
  type NetworkHostPattern,
  type SandboxRuntimeConfig,
} from "@anthropic-ai/sandbox-runtime";
import {
  browserFolders,
  browserMissing,
  browserRules,
  browserSetup,
  closeBrowsers,
  installBrowser,
} from "./install-browser.ts";
import {
  REPO_DIR,
  agentPrivateDir,
  agentWorkspaceDir,
  subagentWorkspaceDir,
  subagentWorkspacesDir,
  type TeamFolders,
} from "./team-folders.ts";

/** The PATH that a sandboxed command starts with. */
export const SANDBOX_PATH =
  "/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin";

/** The private networks. No name may lead to an address in them. */
const LOCAL_NETWORKS = [
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "100.64.0.0/10",
  "fc00::/7",
];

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
 * Allows a host only when it is on the internet. The local machine and the
 * local network are closed, because the server and its database listen
 * there.
 */
export function allowHost({ host }: NetworkHostPattern): Promise<boolean> {
  return Promise.resolve(!LOCAL_HOSTS.test(host) && !isLocalAddress(host));
}

/** This machine's temporary folders, which hold copies of the repository's files. */
const TEMP_FOLDERS = ["/private/tmp", "/private/var/folders"];

/** What no command in the sandbox may read, including the host's own commands. */
function deniedReads(folders: TeamFolders): string[] {
  return [
    "~/",
    REPO_DIR,
    folders.private,
    folders.workspace,
    folders.agents,
    folders.agentHome,
    folders.browser,
    folders.formerTeam,
    ...TEMP_FOLDERS,
    ...folders.hidden,
  ];
}

/** Throws when the team's folder is in a temporary folder, where no command in the sandbox could read the team's files. */
function checkTeamDirReadable(root: string): void {
  const real = realpathSync(root);
  if (
    TEMP_FOLDERS.some((temp) => real === temp || real.startsWith(`${temp}/`))
  ) {
    throw new Error(
      `FUND_TEAM_DIR is in ${real}, a temporary folder that the sandbox cannot read. Unset it to use the default.`,
    );
  }
}

const DENIED_WRITES = ["/tmp/claude", "/private/tmp/claude"];

/** The TMPDIR of an agent's commands: a folder inside their HOME, which is the agent's workspace. */
const AGENT_TMP = ".tmp";

/** The agent whose commands run, with the fields that the sandbox needs. */
export interface SandboxAgent {
  id: string;
  /** The id of the sub-agent that runs the command, when the agent did not run it itself. */
  subagentId?: string;
}

/** Where the commands of an agent, or of its sub-agent, start. It is also their HOME. */
function commandHome(
  folders: TeamFolders,
  { id, subagentId }: SandboxAgent,
): string {
  return subagentId === undefined
    ? agentWorkspaceDir(folders, id)
    : subagentWorkspaceDir(folders, subagentId);
}

/**
 * The filesystem rules for one agent's commands. They read anything except
 * the home folder, the repository, this machine's temporary folders (which
 * hold copies of the repository's files) and the other agents' folders.
 * They write the agent's own folder, its workspace and the team's files.
 * They also read the workspaces of its sub-agents, so that the portfolio
 * manager can check what a sub-agent worked out.
 *
 * The commands of a sub-agent read only the research folder and that
 * sub-agent's workspace, and write only the workspace: a bear case must find
 * its own evidence, so no sub-agent reads the portfolio manager's records.
 */
export function agentFilesystem(
  folders: TeamFolders,
  agent: SandboxAgent,
): SandboxRuntimeConfig["filesystem"] {
  const workspace = commandHome(folders, agent);
  if (agent.subagentId !== undefined) {
    return {
      denyRead: [...deniedReads(folders), folders.files, folders.logs],
      allowRead: [workspace],
      allowWrite: [workspace],
      denyWrite: DENIED_WRITES,
    };
  }
  const own = agentPrivateDir(folders, agent.id);
  return {
    denyRead: deniedReads(folders),
    allowRead: [own, workspace, subagentWorkspacesDir(folders)],
    allowWrite: [own, workspace, folders.files],
    denyWrite: DENIED_WRITES,
  };
}

/**
 * The filesystem rules for the host's own commands on the team's files. They
 * read what an agent reads and nothing more, so a link that an agent puts
 * in the folder reaches only what an agent can reach anyway.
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
 * The filesystem rules for the host's own commands on one agent's own
 * folder. They read what that agent reads and write only its own folder, so
 * a link that the agent puts there reaches only what the agent can reach
 * anyway.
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
  checkTeamDirReadable(folders.root);
  ready ??= SandboxManager.initialize(
    {
      network: {
        allowedDomains: [],
        deniedDomains: [],
        deniedResolvedAddresses: LOCAL_NETWORKS,
      },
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

let browserReady: Promise<{ failed?: string }> | undefined;

/** Puts the browser's program in the team's folder, once in this process. A failure is an answer, because the agent can work without the browser. */
function prepareBrowser(folders: TeamFolders): Promise<{ failed?: string }> {
  browserReady ??= (async () => {
    const port = SandboxManager.getProxyPort();
    const password = SandboxManager.getProxyAuthToken();
    if (port === undefined || password === undefined) {
      throw new Error("The sandbox has no proxy.");
    }
    withRules(
      await wrap("true", hostFilesystem(folders, { write: false })),
      "",
    );
    await closeBrowsers(folders);
    installBrowser(folders, {
      server: `http://127.0.0.1:${String(port)}`,
      username: "srt",
      password,
    });
    return {};
  })().catch((error: unknown) => ({
    failed: error instanceof Error ? error.message : String(error),
  }));
  return browserReady;
}

/** Closes the browser of an agent or a sub-agent, or every browser when `agent` is not given. A later command can open a new one. */
export function closeBrowser(
  folders: TeamFolders,
  agent?: SandboxAgent,
): Promise<void> {
  return closeBrowsers(
    folders,
    agent === undefined ? undefined : commandHome(folders, agent),
  );
}

export async function resetSandbox(): Promise<void> {
  if (ready === undefined) return;
  ready = undefined;
  browserReady = undefined;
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
  // The sandbox library sets JAVA_TOOL_OPTIONS to a file of the host,
  // which the sandbox cannot read anyway. Remove it so that no host path
  // shows in the environment.
  return SandboxManager.wrapWithSandbox(
    `unset JAVA_TOOL_OPTIONS\n${script}`,
    "bash",
    { filesystem },
    undefined,
    { commandId: randomBytes(16).toString("base64url") },
  );
}

/** Adds `rules` at the end of the macOS sandbox profile in a wrapped command, where they win over the earlier ones. */
function withRules(wrapped: string, rules: string): string {
  const profile = /sandbox-exec -p '[^']*(?:'"'"'[^']*)*(?=')/;
  if (!profile.test(wrapped) || rules.includes("'")) {
    throw new Error("The sandbox library wraps a command in another way now.");
  }
  return wrapped.replace(profile, (found) => `${found}\n${rules}`);
}

/**
 * Runs `command` with bash in the sandbox of `agent`, in its workspace,
 * with a clean environment: no secret and nothing of the host's variables.
 * With `browser`, the command can use the agent's browser.
 */
export async function runInSandbox(
  folders: TeamFolders,
  agent: SandboxAgent,
  command: string,
  {
    stdin,
    timeoutMs,
    maxOutput = 60_000,
    browser = false,
  }: {
    stdin?: string;
    timeoutMs?: number;
    maxOutput?: number;
    browser?: boolean;
  } = {},
): Promise<SandboxRun> {
  await initialize(folders);
  const home = commandHome(folders, agent);
  mkdirSync(home, { recursive: true });
  const tmp = path.join(home, AGENT_TMP);
  const filesystem = agentFilesystem(folders, agent);
  const failed = browser ? (await prepareBrowser(folders)).failed : undefined;
  const opens = browser && failed === undefined;
  if (opens) {
    const { read, write } = browserFolders(folders, home);
    filesystem.allowRead = [...(filesystem.allowRead ?? []), ...read];
    filesystem.allowWrite = [...filesystem.allowWrite, ...write];
  }
  const plain = await wrap(
    [
      `export HOME=${quote(home)} TMPDIR=${quote(tmp)}`,
      // By default pip checks certificates with the system's trust service,
      // which the sandbox blocks because a command could leak data through
      // it. This setting makes pip use its own bundle of certificates, so
      // pip can install.
      "export PIP_USE_DEPRECATED=legacy-certs",
      `mkdir -p "$HOME" "$TMPDIR"`,
      ...(opens ? browserSetup(folders, home) : []),
      ...(failed === undefined ? [] : browserMissing(failed)),
      `cd ${quote(home)} || exit 1`,
      command,
    ].join("\n"),
    filesystem,
  );
  const wrapped = opens ? withRules(plain, browserRules(folders, home)) : plain;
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
 * Runs a Python script of the host in the sandbox, with the rules of
 * `hostFilesystem`, or of `ownFolderFilesystem` when `as` is given. It runs
 * in the team's root and gets `args` as its arguments. Stdout is kept
 * whole, as bytes, and stderr is cut to 2,000 characters.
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
