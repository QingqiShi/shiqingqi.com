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
import { roleWrites, type SandboxAgent } from "./run-in-sandbox.ts";
import {
  restoreOwnFiles,
  restoreTeamFiles,
  sandboxedFolder,
  sandboxedOwnFolder,
  type RestoredFile,
} from "./sandboxed-folder.ts";
import type { TeamFolders } from "./team-folders.ts";

/** A command of an agent and when it ran, by the host's clock; `end` is unset while it runs. */
export interface CommandWindow {
  start: number;
  end?: number;
  /** The text of the command, which stays in this process. */
  command: string;
}

/** What the agents' turns need of the folders' sync. */
export interface FolderSync {
  /** A command of the agent starts: until it ends, it may write the team's folder. */
  beforeCommand: (agentId: string, command: string) => CommandWindow;
  /** After a command: the team's folder. */
  afterCommand: (agentId: string, window: CommandWindow) => Promise<void>;
  /** At the end of an agent's turn: the team's folder and the agent's own folder. */
  afterTurn: (agentId: string) => Promise<void>;
  /** An agent hired during the day: its own folder is synced from now on. */
  hire: (agent: SandboxAgent) => Promise<void>;
}

/**
 * Reads the server's files for the runner's folders; `held` gives, by the
 * server's path, the sha256 of each file that the folders hold, whose
 * content the server need not send.
 */
export type ReadServerFiles = (
  held: Record<string, string>,
) => Promise<ServerFile[]>;

/** The server's paths of the files of an agent's own folder start with this. */
export function ownPrefix(agentId: string): string {
  return `${PRIVATE_FOLDER}/${agentId}/`;
}

/**
 * An earlier version put the HOME and TMPDIR of an agent's commands in its
 * own folder; what they still hold there is caches, not the agent's work.
 */
function isScratch(path: string): boolean {
  return path.startsWith(".home/") || path.startsWith(".tmp/");
}

export type ServerFile = SyncedFile & Pick<RestoredFile, "staleSha256s">;

/** An agent and when its commands ran. */
export interface AgentCommands {
  agent: SandboxAgent;
  windows: readonly CommandWindow[];
}

/**
 * The agents that can have changed a file of the team's folder. The agents
 * write the folder at the same time and as the same user of this machine,
 * so the program knows the author only from what it saw:
 * - a file that one agent alone may write is that agent's;
 * - else the agent whose command ran when the file changed, and a change
 *   while such a command still runs waits for that command's sync;
 * - when the commands of several agents ran then, the one of them whose
 *   command names the file;
 * - when the time of the change is in no command (a deleted file has none),
 *   the same with the commands that ran since the file was last seen as the
 *   server holds it.
 * With several agents left, or none, the answer is all of them: the version
 * gets no author. A file that differed before this runner process has none
 * either.
 */
export function authorOf(commands: readonly AgentCommands[]): AuthorOf {
  return (file, { mtimeMs, since, until }) => {
    const writers = commands.filter(({ agent }) =>
      roleWrites(agent.role, file),
    );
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
 * The folders that the server keeps a version of: the team's folder, and
 * each agent's own folder under `private/<agent id>/`. The host reaches each
 * only through the sandbox, an agent's own folder as that agent; a change of
 * the team's folder is written as the one agent that `authorOf` gives, and
 * with no author when it gives none or several.
 */
export class SyncedFolders implements FolderSync {
  readonly #folders: TeamFolders;
  readonly #team: FileSync;
  readonly #own = new Map<string, { agent: SandboxAgent; sync: FileSync }>();
  readonly #windows = new Map<string, CommandWindow[]>();

  readonly #server: FileServer;
  readonly #log: (line: string) => void;

  constructor(
    folders: TeamFolders,
    server: FileServer,
    log: (line: string) => void,
  ) {
    this.#folders = folders;
    this.#server = server;
    this.#log = log;
    // A folder named private/ in the team's folder would write the same
    // paths as the agents' own folders, so the server does not keep it.
    this.#team = new FileSync(sandboxedFolder(folders), server, log, {
      ignore: (path) => privateOwner(path) !== undefined,
    });
  }

  /**
   * Syncs the agent's own folder, from the next `open`. Each agent on the
   * team joins before `open`; an agent that was dismissed during the team
   * session stays, because a turn of it may still be running.
   */
  join(agent: SandboxAgent): void {
    if (this.#own.has(agent.id)) return;
    this.#own.set(agent.id, {
      agent,
      sync: new FileSync(
        sandboxedOwnFolder(this.#folders, agent),
        this.#server,
        this.#log,
        { prefix: ownPrefix(agent.id), ignore: isScratch },
      ),
    });
  }

  /** An agent hired during the day: its own folder is new, and the server has no file of it. */
  async hire(agent: SandboxAgent): Promise<void> {
    this.join(agent);
    await this.#own.get(agent.id)?.sync.start([]);
  }

  /**
   * At the open of a team session: writes back into each folder the server's
   * files that are missing there, and those that the user set back while
   * the folder holds a version of the server; it overwrites nothing else
   * and deletes nothing. Then it starts the sync from the server's files.
   * When a folder holds, of a file that the user set back, content that
   * the server does not have, it first saves that content, which the
   * server puts below the user's version, and then does all of it once
   * more. The server sends no content of a file that the folders hold as
   * it does. Gives the server's files and how many files it wrote.
   */
  async open(
    read: ReadServerFiles,
  ): Promise<{ files: ServerFile[]; team: number; own: number }> {
    let files = await read(await this.#held());
    let wrote = await this.#restore(files);
    const unsaved = files.filter(
      (file) => file.staleSha256s !== undefined && !this.holds(file.path),
    );
    if (unsaved.length > 0) {
      await this.#team.sync(this.#syncer(), this.#authorOf);
      for (const { agent, sync } of this.#own.values()) {
        await sync.sync(agent.id);
      }
      files = await read(await this.#held());
      const again = await this.#restore(files);
      wrote = { team: wrote.team + again.team, own: wrote.own + again.own };
    }
    return { files, ...wrote };
  }

  /** After `open`: the folder has the file as the server holds it. */
  holds(path: string): boolean {
    const own = privateOwner(path);
    return own === undefined
      ? this.#team.heldAtStart(path)
      : this.#own.get(own)?.sync.heldAtStart(path) === true;
  }

  // A sync is one agent's call. At the open no agent has the turn, so the
  // call is the PM's; the version still gets its author from `authorOf`.
  #syncer(): string {
    const agents = [...this.#own.values()].map(({ agent }) => agent);
    return (agents.find(({ role }) => role === "pm") ?? agents[0]).id;
  }

  /** What every folder holds now, by the server's path. */
  async #held(): Promise<Record<string, string>> {
    const held = await this.#team.held();
    for (const { sync } of this.#own.values()) {
      for (const [path, sha256] of await sync.held()) held.set(path, sha256);
    }
    return Object.fromEntries(held);
  }

  async #restore(
    serverFiles: readonly ServerFile[],
  ): Promise<{ team: number; own: number }> {
    // A file without content is one that its folder held as the server does.
    const toWrite = serverFiles.flatMap(({ content, ...file }) =>
      content === undefined ? [] : [{ ...file, content }],
    );
    const team = await restoreTeamFiles(
      this.#folders,
      toWrite.filter((file) => privateOwner(file.path) === undefined),
    );
    await this.#team.start(serverFiles);
    let own = 0;
    for (const { agent, sync } of this.#own.values()) {
      const prefix = ownPrefix(agent.id);
      const mine = toWrite.flatMap((file) => {
        if (!file.path.startsWith(prefix)) return [];
        const path = file.path.slice(prefix.length);
        return isScratch(path) ? [] : [{ ...file, path }];
      });
      own += (await restoreOwnFiles(this.#folders, agent, mine)).length;
      await sync.start(serverFiles);
    }
    return { team: team.length, own };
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

  // A sync waits in a queue, so it reads the commands when it runs.
  readonly #authorOf: AuthorOf = (file, change) =>
    authorOf(
      [...this.#own.values()].map(({ agent }) => ({
        agent,
        windows: this.#windows.get(agent.id) ?? [],
      })),
    )(file, change);
}
