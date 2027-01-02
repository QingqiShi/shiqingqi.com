import {
  chmodSync,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import {
  DEFAULT_TEAM_DIR,
  DEV_TEAM_DIR,
  teamDir,
} from "#src/research/research-dir.ts";
import { migrateTeamFolder } from "./migrate-team-folder.ts";

/** The repository, which holds the runner's own code. No agent may read it. */
export const REPO_DIR = path.resolve(import.meta.dirname, "../../../..");

/**
 * The folders of the team, all under one root outside the home folder:
 * - `research`: the research tools' raw files. Only the host writes it.
 * - `files`: the team's shared files, which every agent's sandbox reads and
 *   writes. The host reaches it only through a sandbox, because an agent
 *   can put a symbolic link there.
 * - `logs`: copies of what the server holds: the team sessions, the orders
 *   and the trade log. Only the host writes it.
 * - `private/<agent>`: each agent's own folder. Only its sandbox reads and
 *   writes it. The server keeps a version of each of its text files.
 * - `workspace/<agent>`: each agent's workspace. Its commands start there,
 *   and it is the agent's HOME. Only its sandbox reads and writes it. The
 *   server keeps nothing from it.
 * - `agents/<agent>`: the working folder of each agent session. The sandbox
 *   can neither read nor write it.
 * - `agent-home`: the home folder of the agent sessions, with their
 *   transcripts. The sandbox can neither read nor write it.
 * - `browser`: the agents' browser: its program, and a folder for each
 *   browser that runs. An agent reads the program and writes only the folder
 *   of its own browser.
 * - `former-team`: what the former team left in the other folders, moved
 *   aside once. The sandbox can neither read nor write it.
 */
export interface TeamFolders {
  root: string;
  research: string;
  files: string;
  logs: string;
  private: string;
  workspace: string;
  agents: string;
  agentHome: string;
  browser: string;
  formerTeam: string;
  /** The folders of other teams. No command in the sandbox can read them. A local team hides the real fund's folder, and the real fund's team hides the local one. */
  hidden: readonly string[];
}

function inside(child: string, parent: string): boolean {
  const relative = path.relative(parent, child);
  return (
    relative === "" ||
    (!relative.startsWith("..") && !path.isAbsolute(relative))
  );
}

/** The team's folders for the server at `baseUrl`, or for a local server when `baseUrl` is not given. */
export function teamFolders(
  env: Partial<Record<string, string>>,
  baseUrl?: string,
): TeamFolders {
  const root = teamDir(env, baseUrl);
  if (inside(root, homedir()) || inside(root, REPO_DIR)) {
    throw new Error(
      "FUND_TEAM_DIR must be outside the home folder and the repository, because the agents see its path. Unset it to use the default.",
    );
  }
  return {
    root,
    research: path.join(root, "research"),
    files: path.join(root, "files"),
    logs: path.join(root, "logs"),
    private: path.join(root, "private"),
    workspace: path.join(root, "workspace"),
    agents: path.join(root, "agents"),
    agentHome: path.join(root, "agent-home"),
    browser: path.join(root, "browser"),
    formerTeam: path.join(root, "former-team"),
    hidden: [DEFAULT_TEAM_DIR, DEV_TEAM_DIR].filter((dir) => dir !== root),
  };
}

export function agentPrivateDir(folders: TeamFolders, agentId: string): string {
  return path.join(folders.private, agentId);
}

export function agentWorkspaceDir(
  folders: TeamFolders,
  agentId: string,
): string {
  return path.join(folders.workspace, agentId);
}

const SUBAGENTS = "sub-agents";

/** The folder that holds the workspace of each sub-agent. */
export function subagentWorkspacesDir(folders: TeamFolders): string {
  return path.join(folders.workspace, SUBAGENTS);
}

/** The workspace of one sub-agent. */
export function subagentWorkspaceDir(
  folders: TeamFolders,
  subagentId: string,
): string {
  return path.join(
    subagentWorkspacesDir(folders),
    subagentId.replaceAll(/[^\w-]/g, "_"),
  );
}

export function agentProcessDir(folders: TeamFolders, agentId: string): string {
  return path.join(folders.agents, agentId);
}

/**
 * Creates the folders. The host creates an agent's own folder, empty, the
 * first time. After that only the agent's sandbox writes in it.
 */
export function makeTeamFolders(
  folders: TeamFolders,
  agentIds: readonly string[],
): void {
  migrateTeamFolder(folders);
  for (const dir of [folders.research, folders.files, folders.logs]) {
    mkdirSync(dir, { recursive: true });
  }
  // An earlier version wrote copies of the files and minutes here. Remove
  // them, because the agents can read them and they are out of date.
  rmSync(path.join(folders.root, "memory"), { recursive: true, force: true });
  // An earlier version kept the raw files of Yahoo Finance and of the
  // economic sources here. Remove them, because the agents can read them and
  // nothing fetches them again.
  for (const source of ["yahoo", "releases", "treasury", "bls", "ny-fed"]) {
    rmSync(path.join(folders.research, source), {
      recursive: true,
      force: true,
    });
  }
  // An earlier version kept the agents' own folders in work/. Move the top
  // folder only: the host does not open a path inside it.
  const work = path.join(folders.root, "work");
  if (existsSync(work) && !existsSync(folders.private)) {
    renameSync(work, folders.private);
  }
  for (const id of agentIds) makeAgentFolders(folders, id);
  // No sub-agent goes on in a later runner process, so nothing needs its workspace there.
  rmSync(subagentWorkspacesDir(folders), { recursive: true, force: true });
  mkdirSync(subagentWorkspacesDir(folders), { recursive: true });
  makeAgentHome(folders.agentHome);
}

/** Creates an agent's own folder, its workspace and its agent session's working folder, when they do not exist. */
export function makeAgentFolders(folders: TeamFolders, agentId: string): void {
  mkdirSync(agentPrivateDir(folders, agentId), { recursive: true });
  mkdirSync(agentWorkspaceDir(folders, agentId), { recursive: true });
  mkdirSync(agentProcessDir(folders, agentId), { recursive: true });
}

/**
 * Creates the home folder of the agent sessions. It keeps their settings
 * and transcripts apart from the user's own Claude Code.
 */
function makeAgentHome(agentHome: string): void {
  mkdirSync(agentHome, { recursive: true });
  chmodSync(agentHome, 0o700);
  const settings = path.join(agentHome, ".claude.json");
  // An earlier runner left these settings read-only, and an agent session writes them.
  if (existsSync(settings)) chmodSync(settings, 0o600);
  mkdirSync(path.join(agentHome, "Library"), { recursive: true });
  mkdirSync(path.join(agentHome, ".claude"), { recursive: true });
  const keychains = path.join(agentHome, "Library", "Keychains");
  // The subscription login is in the keychain, which macOS looks up through
  // the home folder. This link lets an agent session find it.
  if (!existsSync(keychains)) {
    symlinkSync(path.join(homedir(), "Library", "Keychains"), keychains);
  }
}
