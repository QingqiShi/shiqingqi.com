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

/** The repository: the program's own code, which no agent may read. */
export const REPO_DIR = path.resolve(import.meta.dirname, "../../../..");

/**
 * The folders of the team, all under one root outside the home folder:
 * - `research`: the research tools' raw files, written by the host only.
 * - `files`: the team's shared files, which every agent's sandbox reads and
 *   writes. The host reaches it only through a sandbox, because an agent
 *   can put a link there.
 * - `logs`: what the server holds of the team sessions, the orders and the
 *   trade log, written by the host only.
 * - `private/<agent>`: each agent's own folder, read and written only by its
 *   sandbox. The server keeps a version of each of its text files.
 * - `workspace/<agent>`: each agent's workspace, where its commands start
 *   and its HOME, read and written only by its sandbox. The server keeps
 *   nothing of it.
 * - `agents/<agent>`: the working folder of each agent's agent process,
 *   which the sandbox can neither read nor write.
 * - `agent-home`: the home folder of the agent processes, with their
 *   transcripts. The sandbox can neither read nor write it.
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
  /** The folders of other teams, which no command in the sandbox reads: the real fund's folder for a local team, and the local one for the real fund's. */
  hidden: readonly string[];
}

function inside(child: string, parent: string): boolean {
  const relative = path.relative(parent, child);
  return (
    relative === "" ||
    (!relative.startsWith("..") && !path.isAbsolute(relative))
  );
}

/** The team's folders for the server at `baseUrl`; a local server when none is given. */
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

export function agentProcessDir(folders: TeamFolders, agentId: string): string {
  return path.join(folders.agents, agentId);
}

/**
 * Makes the folders. The host makes an agent's own folder empty the first
 * time; after that only the agent's sandbox writes in it.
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
  makeAgentHome(folders.agentHome);
}

/** Makes an agent's own folder, its workspace and its agent process's folder, when they are not there. */
export function makeAgentFolders(folders: TeamFolders, agentId: string): void {
  mkdirSync(agentPrivateDir(folders, agentId), { recursive: true });
  mkdirSync(agentWorkspaceDir(folders, agentId), { recursive: true });
  mkdirSync(agentProcessDir(folders, agentId), { recursive: true });
}

/**
 * Makes the home folder of the agent processes, which keeps their settings
 * and transcripts apart from the user's own Claude Code.
 */
function makeAgentHome(agentHome: string): void {
  mkdirSync(agentHome, { recursive: true });
  chmodSync(agentHome, 0o700);
  const settings = path.join(agentHome, ".claude.json");
  // An earlier runner left these settings read-only; the agent process writes them.
  if (existsSync(settings)) chmodSync(settings, 0o600);
  mkdirSync(path.join(agentHome, "Library"), { recursive: true });
  mkdirSync(path.join(agentHome, ".claude"), { recursive: true });
  const keychains = path.join(agentHome, "Library", "Keychains");
  // The login of the subscription is in the keychain, which macOS finds
  // through the home folder. This link lets the agent process find it.
  if (!existsSync(keychains)) {
    symlinkSync(path.join(homedir(), "Library", "Keychains"), keychains);
  }
}
