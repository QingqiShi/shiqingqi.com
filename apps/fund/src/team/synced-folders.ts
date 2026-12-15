import {
  PRIVATE_FOLDER,
  privateOwner,
} from "#src/fund/files/check-file-path.ts";
import {
  FileSync,
  type AuthorOf,
  type FileServer,
  type ServerFile as SyncedFile,
} from "./file-sync.ts";
import { agentWrites, type SandboxAgent } from "./run-in-sandbox.ts";
import {
  sandboxedFolder,
  sandboxedOwnFolder,
  type DeletedFile,
  type HostScriptRunner,
  type RestoredFile,
  type SandboxedFolder,
} from "./sandboxed-folder.ts";
import type { TeamFolders } from "./team-folders.ts";

/** A command of an agent and the time span in which it ran, by the host's clock. `end` is unset while the command runs. */
export interface CommandWindow {
  start: number;
  end?: number;
  /** The text of the command, which stays in this process. */
  command: string;
}

/** What the agents' turns need from the folder sync. */
export interface FolderSync {
  /** Called when a command of the agent starts. Until the command ends, it may write the team's folder. */
  beforeCommand: (agentId: string, command: string) => CommandWindow;
  /** Syncs the team's folder after a command. */
  afterCommand: (agentId: string, window: CommandWindow) => Promise<void>;
  /** Syncs the team's folder and the agent's own folder at the end of the agent's turn. */
  afterTurn: (agentId: string) => Promise<void>;
}

/**
 * Reads the server's files for the runner's folders. `held` maps the
 * server's path of each file that the folders hold to its sha256, so that
 * the server sends no content for those files. `owners` lists the agents
 * whose own folders the runner holds, so that the server leaves out the
 * own folders of the agents that left the team.
 */
export type ReadServerFiles = (
  held: Record<string, string>,
  owners: string[],
) => Promise<(ServerFile | DeletedFile)[]>;

/** The prefix of the server's paths for the files in an agent's own folder. */
export function ownPrefix(agentId: string): string {
  return `${PRIVATE_FOLDER}/${agentId}/`;
}

/**
 * An earlier version of the runner put the HOME and TMPDIR of an agent's
 * commands in the agent's own folder. What is still in `.home/` and `.tmp/`
 * is caches, not the agent's work.
 */
function isScratch(path: string): boolean {
  return path.startsWith(".home/") || path.startsWith(".tmp/");
}

export type ServerFile = SyncedFile & Pick<RestoredFile, "staleSha256s">;

function isLive(file: ServerFile | DeletedFile): file is ServerFile {
  return !("deleted" in file);
}

/** An agent and the time spans of its commands. */
export interface AgentCommands {
  agent: SandboxAgent;
  windows: readonly CommandWindow[];
}

/**
 * Finds who wrote a file of the team's folder. The agents write the folder
 * at the same time and as the same user of this machine, so the runner can
 * only infer the author from what it saw. It checks in this order:
 * - When only one agent may write the file, that agent is the author.
 * - Otherwise the author is the agent whose command ran when the file
 *   changed. When such a command is still running, the answer waits for
 *   that command's sync.
 * - When commands of several agents ran then, the author is the one whose
 *   command names the file.
 * - When the time of the change falls in no command (a deleted file has no
 *   time), the same rules apply to the commands that ran since the file was
 *   last seen as the server holds it.
 * When several agents are still possible, the result lists all of them, and
 * when none is, it is empty. Either way the version gets no author. A file
 * that already differed before this runner process started has no author
 * either.
 */
export function authorOf(commands: readonly AgentCommands[]): AuthorOf {
  return (file, { mtimeMs, since, until }) => {
    const writers = agentWrites(file) ? commands : [];
    if (writers.length === 1) return [writers[0].agent.id];
    if (since === undefined) return [];
    const during = (from: number, to: number) =>
      writers.flatMap(({ agent, windows }) =>
        windows
          .filter(
            (window) =>
              window.start <= to &&
              (window.end ?? Number.POSITIVE_INFINITY) >= from,
          )
          .map((window) => ({ id: agent.id, window })),
      );
    let ran = mtimeMs === undefined ? [] : during(mtimeMs, mtimeMs);
    if (ran.some(({ window }) => window.end === undefined)) return undefined;
    if (ran.length === 0) ran = during(since, until);
    const agents = [...new Set(ran.map(({ id }) => id))];
    if (agents.length <= 1) return agents;
    const named = [
      ...new Set(
        ran
          .filter(({ window }) => window.command.includes(file))
          .map(({ id }) => id),
      ),
    ];
    return named.length === 1 ? named : agents;
  };
}

/**
 * The folders that the server keeps versions of: the team's folder, and each
 * agent's own folder under `private/<agent id>/`. The host reaches each
 * folder only through the sandbox, and an agent's own folder as that agent.
 * A change in the team's folder is saved with the author that `authorOf`
 * finds, or with no author when `authorOf` finds none or several.
 */
export class SyncedFolders implements FolderSync {
  readonly #folders: TeamFolders;
  readonly #teamFolder: SandboxedFolder;
  readonly #team: FileSync;
  readonly #own = new Map<
    string,
    { agent: SandboxAgent; folder: SandboxedFolder; sync: FileSync }
  >();
  readonly #windows = new Map<string, CommandWindow[]>();

  readonly #server: FileServer;
  readonly #log: (line: string) => void;
  readonly #runScript: HostScriptRunner | undefined;

  constructor(
    folders: TeamFolders,
    server: FileServer,
    log: (line: string) => void,
    runScript?: HostScriptRunner,
  ) {
    this.#folders = folders;
    this.#server = server;
    this.#log = log;
    this.#runScript = runScript;
    this.#teamFolder = sandboxedFolder(folders, runScript);
    // A folder named private/ in the team's folder would have the same
    // server paths as the agents' own folders, so the sync leaves it out.
    this.#team = new FileSync(this.#teamFolder, server, log, {
      ignore: (path) => privateOwner(path) !== undefined,
    });
  }

  /**
   * Starts syncing the agent's own folder at the next `open`. Every agent on
   * the team joins before `open`. An agent dismissed during the team session
   * stays joined, because a turn of it may still be running.
   */
  join(agent: SandboxAgent): void {
    if (this.#own.has(agent.id)) return;
    const folder = sandboxedOwnFolder(this.#folders, agent, this.#runScript);
    this.#own.set(agent.id, {
      agent,
      folder,
      sync: new FileSync(folder, this.#server, this.#log, {
        prefix: ownPrefix(agent.id),
        ignore: isScratch,
      }),
    });
  }

  /**
   * Runs when a team session opens. Reads the server's files and writes
   * two kinds of file into the folders: files that are missing there, and
   * files that the user reverted to an earlier version, when the folder's
   * copy still has the content of an older version. It removes a file that
   * the user deleted, when the folder's copy has the content of one of its
   * versions. It overwrites and removes nothing else. Then it starts the
   * sync from the server's files that are not deleted.
   *
   * The folder's copy of a reverted file may hold content that the server
   * has no version of. `open` then first saves that content, which the
   * server stores below the user's version, and repeats the read and the
   * write once.
   *
   * The server sends no content for a file that a folder already holds as
   * the server does. Returns the server's files that are not deleted, how
   * many files it wrote and how many it removed.
   */
  async open(read: ReadServerFiles): Promise<{
    files: ServerFile[];
    team: number;
    own: number;
    removed: number;
  }> {
    let files = await read(await this.#held(), [...this.#own.keys()]);
    let wrote = await this.#restore(files);
    const unsaved = files.filter(
      (file) =>
        isLive(file) &&
        file.staleSha256s !== undefined &&
        !this.holds(file.path),
    );
    if (unsaved.length > 0) {
      await this.#team.sync(this.#syncer(), this.#authorOf);
      for (const { agent, sync } of this.#own.values()) {
        await sync.sync(agent.id);
      }
      files = await read(await this.#held(), [...this.#own.keys()]);
      const again = await this.#restore(files);
      wrote = {
        team: wrote.team + again.team,
        own: wrote.own + again.own,
        removed: wrote.removed + again.removed,
      };
    }
    return { files: files.filter(isLive), ...wrote };
  }

  /** After `open`, true when the folder has the file as the server holds it. */
  holds(path: string): boolean {
    const own = privateOwner(path);
    return own === undefined
      ? this.#team.heldAtStart(path)
      : this.#own.get(own)?.sync.heldAtStart(path) === true;
  }

  // Each sync is made as one agent. At `open` no agent has a turn, so the
  // sync is made as the PM. The version still gets its author from `authorOf`.
  #syncer(): string {
    const agents = [...this.#own.values()].map(({ agent }) => agent);
    return (agents.find(({ role }) => role === "pm") ?? agents[0]).id;
  }

  /** The sha256 of every file that the folders hold now, by the server's path. */
  async #held(): Promise<Record<string, string>> {
    const held = await this.#team.held();
    for (const { sync } of this.#own.values()) {
      for (const [path, sha256] of await sync.held()) held.set(path, sha256);
    }
    return Object.fromEntries(held);
  }

  async #restore(
    serverFiles: readonly (ServerFile | DeletedFile)[],
  ): Promise<{ team: number; own: number; removed: number }> {
    const live = serverFiles.filter(isLive);
    const deleted = new Set(
      serverFiles.flatMap((file) => (isLive(file) ? [] : [file.path])),
    );
    // The server sends no content for a file that its folder already holds as the server does.
    const changes = serverFiles.flatMap(
      (file): (RestoredFile | DeletedFile)[] => {
        if (!isLive(file)) return [file];
        const { content, ...rest } = file;
        return content === undefined ? [] : [{ ...rest, content }];
      },
    );
    let removed = 0;
    const count = (changed: readonly string[], prefix = "") => {
      const gone = changed.filter((path) => deleted.has(`${prefix}${path}`));
      removed += gone.length;
      return changed.length - gone.length;
    };
    const team = count(
      await this.#teamFolder.restore(
        changes.filter((file) => privateOwner(file.path) === undefined),
      ),
    );
    await this.#team.start(live);
    let own = 0;
    for (const { agent, folder, sync } of this.#own.values()) {
      const prefix = ownPrefix(agent.id);
      const mine = changes.flatMap((file) => {
        if (!file.path.startsWith(prefix)) return [];
        const path = file.path.slice(prefix.length);
        return isScratch(path) ? [] : [{ ...file, path }];
      });
      own += count(await folder.restore(mine), prefix);
      await sync.start(live);
    }
    return { team, own, removed };
  }

  beforeCommand(agentId: string, command: string): CommandWindow {
    const window: CommandWindow = { start: Date.now(), command };
    const windows = this.#windows.get(agentId) ?? [];
    windows.push(window);
    this.#windows.set(agentId, windows);
    return window;
  }

  afterCommand(agentId: string, window: CommandWindow): Promise<void> {
    window.end = Date.now();
    return this.#team.sync(agentId, this.#authorOf);
  }

  async afterTurn(agentId: string): Promise<void> {
    await this.#team.sync(agentId, this.#authorOf);
    await this.#own.get(agentId)?.sync.sync(agentId);
  }

  // A sync waits in a queue, so it reads the commands when it runs, not when it is queued.
  readonly #authorOf: AuthorOf = (file, change) =>
    authorOf(
      [...this.#own.values()].map(({ agent }) => ({
        agent,
        windows: this.#windows.get(agent.id) ?? [],
      })),
    )(file, change);
}
