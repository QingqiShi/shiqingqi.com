import {
  PRIVATE_FOLDER,
  privateOwner,
} from "#src/fund/files/check-file-path.ts";
import {
  FileSync,
  type AuthorOf,
  type FilePlatform,
  type PlatformFile as SyncedFile,
} from "./file-sync.ts";
import { roleWrites, type SandboxSeat } from "./run-in-sandbox.ts";
import {
  restoreOwnFiles,
  restoreTeamFiles,
  sandboxedFolder,
  sandboxedOwnFolder,
  type RestoredFile,
} from "./sandboxed-folder.ts";
import type { TeamFolders } from "./team-folders.ts";

/** A command of a seat and when it ran, by the host's clock; `end` is unset while it runs. */
export interface CommandWindow {
  start: number;
  end?: number;
  /** The text of the command, which stays in this process. */
  command: string;
}

/** What the seats' turns need of the folders' sync. */
export interface FolderSync {
  /** A command of the seat starts: until it ends, it may write the team's folder. */
  beforeCommand: (seatId: string, command: string) => CommandWindow;
  /** After a command: the team's folder. */
  afterCommand: (seatId: string, window: CommandWindow) => Promise<void>;
  /** At the end of a seat's turn: the team's folder and the seat's own folder. */
  afterTurn: (seatId: string) => Promise<void>;
  /** A seat hired during the day: its own folder is kept from now on. */
  hire: (seat: SandboxSeat) => Promise<void>;
}

/**
 * Reads the platform's files for the runner's folders; `held` gives, by the
 * platform's path, the sha256 of each file that the folders hold, whose
 * content the platform need not send.
 */
export type ReadPlatformFiles = (
  held: Record<string, string>,
) => Promise<PlatformFile[]>;

/** The platform's paths of the files of a seat's own folder start with this. */
export function ownPrefix(seatId: string): string {
  return `${PRIVATE_FOLDER}/${seatId}/`;
}

/**
 * An earlier version put the HOME and TMPDIR of a seat's commands in its
 * own folder; what they still hold there is caches, not the seat's work.
 */
function isScratch(path: string): boolean {
  return path.startsWith(".home/") || path.startsWith(".tmp/");
}

export type PlatformFile = SyncedFile & Pick<RestoredFile, "staleSha256s">;

/** A seat and when its commands ran. */
export interface SeatCommands {
  seat: SandboxSeat;
  windows: readonly CommandWindow[];
}

/**
 * The seats that can have changed a file of the team's folder. The seats
 * write the folder at the same time and as the same user of this machine,
 * so the program knows the author only from what it saw:
 * - a file that one seat alone may write is that seat's;
 * - else the seat whose command ran when the file changed, and a change
 *   while such a command still runs waits for that command's sync;
 * - when the commands of several seats ran then, the one of them whose
 *   command names the file;
 * - when the time of the change is in no command (a deleted file has none),
 *   the same with the commands that ran since the file was last seen as the
 *   platform holds it.
 * With several seats left, or none, the answer is all of them: the version
 * gets no author. A file that differed before this run has none either.
 */
export function authorOf(commands: readonly SeatCommands[]): AuthorOf {
  return (file, { mtimeMs, since, until }) => {
    const writers = commands.filter(({ seat }) => roleWrites(seat.role, file));
    if (writers.length === 1) return [writers[0].seat.id];
    if (since === undefined) return [];
    const during = (from: number, to: number) =>
      writers.flatMap(({ seat, windows }) =>
        windows
          .filter(
            (window) =>
              window.start <= to &&
              (window.end ?? Number.POSITIVE_INFINITY) >= from,
          )
          .map((window) => ({ id: seat.id, window })),
      );
    let ran = mtimeMs === undefined ? [] : during(mtimeMs, mtimeMs);
    if (ran.some(({ window }) => window.end === undefined)) return undefined;
    if (ran.length === 0) ran = during(since, until);
    const seats = [...new Set(ran.map(({ id }) => id))];
    if (seats.length <= 1) return seats;
    const named = [
      ...new Set(
        ran
          .filter(({ window }) => window.command.includes(file))
          .map(({ id }) => id),
      ),
    ];
    return named.length === 1 ? named : seats;
  };
}

/**
 * The folders that the platform keeps a version of: the team's folder, and
 * each seat's own folder under `private/<seat id>/`. The host reaches each
 * only through the sandbox, a seat's own folder as that seat; a change of
 * the team's folder is written as the one seat that `authorOf` gives, and
 * with no author when it gives none or several.
 */
export class KeptFolders implements FolderSync {
  readonly #folders: TeamFolders;
  readonly #team: FileSync;
  readonly #own = new Map<string, { seat: SandboxSeat; sync: FileSync }>();
  readonly #windows = new Map<string, CommandWindow[]>();

  readonly #platform: FilePlatform;
  readonly #log: (line: string) => void;

  constructor(
    folders: TeamFolders,
    platform: FilePlatform,
    log: (line: string) => void,
  ) {
    this.#folders = folders;
    this.#platform = platform;
    this.#log = log;
    // A folder named private/ in the team's folder would write the same
    // paths as the seats' own folders, so the platform does not keep it.
    this.#team = new FileSync(sandboxedFolder(folders), platform, log, {
      ignore: (path) => privateOwner(path) !== undefined,
    });
  }

  /**
   * Keeps the seat's own folder, from the next `open`. Each seat on the
   * team joins before `open`; a seat that was let go during the session
   * stays, because a turn of it may still be running.
   */
  join(seat: SandboxSeat): void {
    if (this.#own.has(seat.id)) return;
    this.#own.set(seat.id, {
      seat,
      sync: new FileSync(
        sandboxedOwnFolder(this.#folders, seat),
        this.#platform,
        this.#log,
        { prefix: ownPrefix(seat.id), ignore: isScratch },
      ),
    });
  }

  /** A seat hired during the day: its own folder is new, and the platform has no file of it. */
  async hire(seat: SandboxSeat): Promise<void> {
    this.join(seat);
    await this.#own.get(seat.id)?.sync.start([]);
  }

  /**
   * At the open of a meeting: writes back into each folder the platform's
   * files that are missing there, and those that the owner set back while
   * the folder holds a version of the platform; it overwrites nothing else
   * and deletes nothing. Then it starts the sync from the platform's files.
   * When a folder holds, of a file that the owner set back, content that
   * the platform does not have, it first saves that content, which the
   * platform puts below the owner's version, and then does all of it once
   * more. The platform sends no content of a file that the folders hold as
   * it does. Gives the platform's files and how many files it wrote.
   */
  async open(
    read: ReadPlatformFiles,
  ): Promise<{ files: PlatformFile[]; team: number; own: number }> {
    let files = await read(await this.#held());
    let wrote = await this.#restore(files);
    const unsaved = files.filter(
      (file) => file.staleSha256s !== undefined && !this.holds(file.path),
    );
    if (unsaved.length > 0) {
      await this.#team.sync(this.#syncer(), this.#authorOf);
      for (const { seat, sync } of this.#own.values()) {
        await sync.sync(seat.id);
      }
      files = await read(await this.#held());
      const again = await this.#restore(files);
      wrote = { team: wrote.team + again.team, own: wrote.own + again.own };
    }
    return { files, ...wrote };
  }

  /** After `open`: the folder has the file as the platform holds it. */
  holds(path: string): boolean {
    const own = privateOwner(path);
    return own === undefined
      ? this.#team.heldAtStart(path)
      : this.#own.get(own)?.sync.heldAtStart(path) === true;
  }

  // A sync is one seat's call. At the open no seat has the turn, so the
  // call is the PM's; the version still gets its author from `authorOf`.
  #syncer(): string {
    const seats = [...this.#own.values()].map(({ seat }) => seat);
    return (seats.find(({ role }) => role === "pm") ?? seats[0]).id;
  }

  /** What every folder holds now, by the platform's path. */
  async #held(): Promise<Record<string, string>> {
    const held = await this.#team.held();
    for (const { sync } of this.#own.values()) {
      for (const [path, sha256] of await sync.held()) held.set(path, sha256);
    }
    return Object.fromEntries(held);
  }

  async #restore(
    platformFiles: readonly PlatformFile[],
  ): Promise<{ team: number; own: number }> {
    // A file without content is one that its folder held as the platform does.
    const toWrite = platformFiles.flatMap(({ content, ...file }) =>
      content === undefined ? [] : [{ ...file, content }],
    );
    const team = await restoreTeamFiles(
      this.#folders,
      toWrite.filter((file) => privateOwner(file.path) === undefined),
    );
    await this.#team.start(platformFiles);
    let own = 0;
    for (const { seat, sync } of this.#own.values()) {
      const prefix = ownPrefix(seat.id);
      const mine = toWrite.flatMap((file) => {
        if (!file.path.startsWith(prefix)) return [];
        const path = file.path.slice(prefix.length);
        return isScratch(path) ? [] : [{ ...file, path }];
      });
      own += (await restoreOwnFiles(this.#folders, seat, mine)).length;
      await sync.start(platformFiles);
    }
    return { team: team.length, own };
  }

  beforeCommand(seatId: string, command: string): CommandWindow {
    const window: CommandWindow = { start: Date.now(), command };
    const windows = this.#windows.get(seatId) ?? [];
    windows.push(window);
    this.#windows.set(seatId, windows);
    return window;
  }

  afterCommand(seatId: string, window: CommandWindow): Promise<void> {
    window.end = Date.now();
    return this.#team.sync(seatId, this.#authorOf);
  }

  async afterTurn(seatId: string): Promise<void> {
    await this.#team.sync(seatId, this.#authorOf);
    await this.#own.get(seatId)?.sync.sync(seatId);
  }

  // A sync waits in a queue, so it reads the commands when it runs.
  readonly #authorOf: AuthorOf = (file, change) =>
    authorOf(
      [...this.#own.values()].map(({ seat }) => ({
        seat,
        windows: this.#windows.get(seat.id) ?? [],
      })),
    )(file, change);
}
