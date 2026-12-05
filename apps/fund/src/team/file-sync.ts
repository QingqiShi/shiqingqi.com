import { createHash } from "node:crypto";
import { z } from "zod";
import type { RunnerToolName } from "#src/fund/runner/runner-tool-inputs.ts";
import type { PlatformAnswer } from "./platform-client.ts";
import {
  MAX_VERSIONED_BYTES,
  type ListedFile,
  type Listing,
} from "./sandboxed-folder.ts";

/** What the sync reaches the platform with: `PlatformClient` or a test's stand-in. */
export interface FilePlatform {
  call: (
    tool: Extract<RunnerToolName, "write_file" | "delete_file">,
    input: unknown,
    seatId: string,
  ) => Promise<PlatformAnswer>;
}

/** A file as the platform holds it, with the number of its version when the platform gave it. */
export interface PlatformFile {
  path: string;
  /** The sha256 of the content, as UTF-8. */
  sha256: string;
  /** Left out when the folder held this content as the platform read it. */
  content?: string;
  version?: number;
}

/** How the sync reads a folder: through the sandbox, or a test's stand-in. */
export interface FolderReader {
  list: () => Promise<Listing>;
  read: (paths: readonly string[]) => Promise<Map<string, Buffer>>;
}

const writtenSchema = z.object({ version: z.number() });
const refusalSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

/** Refusals that mean the platform already holds what the folder holds. */
const ALREADY_SO = new Set(["same_content", "file_deleted", "no_such_file"]);

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

const utf8 = new TextDecoder("utf-8", { fatal: true });

/** The text of a file, or undefined when it is binary: not UTF-8, or with a NUL, which Postgres does not store in text. */
function asText(bytes: Buffer): string | undefined {
  if (bytes.includes(0)) return undefined;
  try {
    return utf8.decode(bytes);
  } catch {
    return undefined;
  }
}

/** What the sync knows of when a file changed. */
export interface FileChange {
  /** When the file last changed; undefined for a deleted file. */
  mtimeMs: number | undefined;
  /**
   * The folder agreed with the platform on this file at this time, and the
   * change came later; undefined when the file differed before this run.
   */
  since: number | undefined;
  /** The sync saw the change at this time. */
  until: number;
}

/**
 * The seats that can have made the change of a file, or undefined to leave
 * it for a later sync. One seat is its author. With none or several, the
 * version gets no author: the program does not guess one.
 */
export type AuthorOf = (
  path: string,
  change: FileChange,
) => readonly string[] | undefined;

export interface FileSyncOptions {
  /** What goes before a path of the folder to make the platform's path, such as `private/pm/`. */
  prefix?: string;
  /** Paths of the folder that the platform does not keep. */
  ignore?: (path: string) => boolean;
  /** The host's clock, which a test replaces. */
  now?: () => number;
}

/**
 * Documents and code get versions. The data that a seat saves beside them
 * stays in the folder only, which keeps the database small.
 */
const DATA_FILE =
  /\.(json|jsonl|ndjson|csv|tsv|xml|parquet|feather|pkl|pickle|npy|npz|sqlite|db|gz|zip|pyc)$/i;

/**
 * Keeps the platform's versions of the files of one folder in step with
 * the folder that the seats write. After each change it finds, it writes a
 * version as the seat whose call or turn it follows.
 */
export class FileSync {
  readonly #folder: FolderReader;
  readonly #platform: FilePlatform;
  readonly #log: (line: string) => void;
  readonly #prefix: string;
  readonly #ignore: (path: string) => boolean;
  /** The hash of each file as the platform holds it; undefined until `start`. */
  #known: Map<string, string> | undefined;
  /** The platform's version that the folder holds of each file, when the folder took it or the sync wrote it. */
  readonly #holds = new Map<string, number>();
  readonly #heldAtStart = new Set<string>();
  /** The platform's files that the folder did not have after the restore; they are not deleted. */
  readonly #unrestored = new Set<string>();
  /** What was logged and left alone already, so that it is logged once. */
  readonly #passed = new Set<string>();
  /** The files that differed from the platform's before this run, with their hash then (null: not in the folder). */
  readonly #differedAtStart = new Map<string, string | null>();
  /** When the last listing started that found a changed file still as the platform held it. */
  readonly #changedSince = new Map<string, number>();
  /** When the last listing started. */
  #listedAt = 0;
  /** The folders that the last listing left out: the platform's files in them are neither changed nor deleted. */
  #skipped: readonly string[] = [];
  readonly #now: () => number;
  #queue: Promise<void> = Promise.resolve();

  constructor(
    folder: FolderReader,
    platform: FilePlatform,
    log: (line: string) => void,
    { prefix = "", ignore = () => false, now = Date.now }: FileSyncOptions = {},
  ) {
    this.#folder = folder;
    this.#platform = platform;
    this.#log = log;
    this.#prefix = prefix;
    this.#ignore = ignore;
    this.#now = now;
  }

  /** The platform's files that belong to this folder, by their path in the folder. */
  #own(files: readonly PlatformFile[]): PlatformFile[] {
    return files.flatMap((file) => {
      if (!file.path.startsWith(this.#prefix)) return [];
      const path = file.path.slice(this.#prefix.length);
      return this.#ignore(path) || this.#inSkipped(path)
        ? []
        : [{ ...file, path }];
    });
  }

  #inSkipped(path: string): boolean {
    return this.#skipped.some((folder) => path.startsWith(`${folder}/`));
  }

  async #listed(): Promise<ListedFile[]> {
    const { files, skipped } = await this.#folder.list();
    this.#skipped = skipped.filter((folder) => !this.#ignore(folder));
    for (const folder of this.#skipped) {
      this.#once(
        `skipped\0${folder}`,
        `   (${this.#prefix}${folder}/ holds an installed or derived environment, which can be built again: it stays in the folder with no versions)`,
      );
    }
    return files.filter((file) => !this.#ignore(file.path));
  }

  /** The sha256 of each file of the folder that the platform can keep, by the platform's path. */
  async held(): Promise<Map<string, string>> {
    return new Map(
      (await this.#listed()).flatMap(({ path, sha256 }) =>
        sha256 === null || DATA_FILE.test(path)
          ? []
          : [[`${this.#prefix}${path}`, sha256] as const],
      ),
    );
  }

  /**
   * Starts from what the platform holds at the open of the meeting, after
   * the restore; it takes only the files under its prefix. A file of the platform that is still not in the folder (a
   * link or a folder holds its name, or another file has the same name but
   * for its case) is logged and is not deleted on the platform. A file that
   * differs from the platform's now was changed before this run, so no
   * command of this run is its author.
   */
  async start(files: readonly PlatformFile[]): Promise<void> {
    this.#listedAt = this.#now();
    const listed = new Map(
      (await this.#listed()).map((file) => [file.path, file.sha256]),
    );
    const own = this.#own(files);
    this.#unrestored.clear();
    for (const file of own) {
      if (listed.has(file.path)) continue;
      this.#unrestored.add(file.path);
      this.#log(
        `   (${this.#prefix}${file.path} is on the platform but could not be written into the folder; it is not deleted)`,
      );
    }
    const known = new Map(own.map((file) => [file.path, file.sha256]));
    this.#known = known;
    this.#changedSince.clear();
    this.#differedAtStart.clear();
    for (const [file, hash] of listed) {
      if (known.get(file) !== hash) this.#differedAtStart.set(file, hash);
    }
    this.#holds.clear();
    this.#heldAtStart.clear();
    for (const { path, version } of own) {
      if (listed.get(path) !== known.get(path)) continue;
      this.#heldAtStart.add(path);
      if (version !== undefined) this.#holds.set(path, version);
    }
  }

  /** At `start` the folder had the file as the platform held it; `path` is the platform's. */
  heldAtStart(path: string): boolean {
    return (
      path.startsWith(this.#prefix) &&
      this.#heldAtStart.has(path.slice(this.#prefix.length))
    );
  }

  /**
   * Compares the folder with what the platform holds, and writes or deletes
   * versions as `seatId`, or as the one seat that `authorOf` gives for a
   * change, or with no author when it gives none or several. It never
   * throws: a failure is logged, and the next sync tries again.
   */
  sync(seatId: string, authorOf: AuthorOf = () => [seatId]): Promise<void> {
    const next = this.#queue.then(() => this.#sync(seatId, authorOf));
    this.#queue = next.catch(() => {});
    return next.catch((error: unknown) => {
      this.#log(
        `   (the team's files could not be compared with the platform's: ${error instanceof Error ? error.message : String(error)})`,
      );
    });
  }

  #once(key: string, line: string): void {
    if (this.#passed.has(key)) return;
    this.#passed.add(key);
    this.#log(line);
  }

  /** When the file was last seen as the platform holds it, in this run. */
  #since(file: string, hash: string | null, listedBefore: number) {
    if (this.#differedAtStart.get(file) === hash) return undefined;
    this.#differedAtStart.delete(file);
    const since = this.#changedSince.get(file) ?? listedBefore;
    this.#changedSince.set(file, since);
    return since;
  }

  async #sync(seatId: string, authorOf: AuthorOf): Promise<void> {
    const known = this.#known;
    if (known === undefined) return;
    const listedBefore = this.#listedAt;
    const started = this.#now();
    const listed = await this.#listed();
    const until = this.#now();
    this.#listedAt = started;
    const present = new Set(listed.map((file) => file.path));
    for (const file of present) this.#unrestored.delete(file);
    const changed = new Map<string, readonly string[]>();
    for (const file of listed) {
      if (DATA_FILE.test(file.path)) {
        this.#once(
          `data\0${file.path}`,
          `   (${this.#prefix}${file.path} is a data file: it stays in the folder with no version)`,
        );
        continue;
      }
      if (file.sha256 === null || file.size > MAX_VERSIONED_BYTES) {
        this.#once(
          `large\0${file.path}\0${String(file.size)}`,
          `   (${this.#prefix}${file.path} has ${String(file.size)} bytes, more than ${String(MAX_VERSIONED_BYTES)}: it stays in the folder with no version)`,
        );
        continue;
      }
      if (known.get(file.path) === file.sha256) {
        this.#changedSince.delete(file.path);
        this.#differedAtStart.delete(file.path);
        continue;
      }
      if (this.#passed.has(`binary\0${file.path}\0${file.sha256}`)) continue;
      const seats = authorOf(file.path, {
        mtimeMs: file.mtimeMs,
        since: this.#since(file.path, file.sha256, listedBefore),
        until,
      });
      if (seats === undefined) continue;
      const as = seats.length === 1 ? seats[0] : seatId;
      if (this.#passed.has(`refused\0${as}\0${file.path}\0${file.sha256}`))
        continue;
      changed.set(file.path, seats);
    }
    const contents = await this.#folder.read([...changed.keys()]);
    for (const [file, bytes] of contents) {
      const seats = changed.get(file);
      if (seats === undefined) continue;
      const hash = sha256(bytes);
      const content = asText(bytes);
      if (content === undefined) {
        this.#once(
          `binary\0${file}\0${hash}`,
          `   (${this.#prefix}${file} is binary, not UTF-8 text: it stays in the folder with no version)`,
        );
        continue;
      }
      await this.#apply(
        seatId,
        seats,
        "write_file",
        { path: file, content },
        hash,
        () => {
          known.set(file, hash);
          this.#changedSince.delete(file);
        },
      );
    }
    for (const file of [...known.keys()]) {
      if (
        present.has(file) ||
        this.#unrestored.has(file) ||
        this.#inSkipped(file)
      )
        continue;
      const seats = authorOf(file, {
        mtimeMs: undefined,
        since: this.#since(file, null, listedBefore),
        until,
      });
      if (seats === undefined) continue;
      const as = seats.length === 1 ? seats[0] : seatId;
      if (this.#passed.has(`refused\0${as}\0${file}\0deleted`)) continue;
      await this.#apply(
        seatId,
        seats,
        "delete_file",
        { path: file },
        "deleted",
        () => {
          known.delete(file);
          this.#changedSince.delete(file);
        },
      );
    }
  }

  /**
   * Writes the change as the one seat of `seats`. With none or several, the
   * call is the syncing seat's and names the seats it can be, and the
   * platform gives the version no author.
   */
  async #apply(
    syncing: string,
    seats: readonly string[],
    tool: "write_file" | "delete_file",
    input: { path: string; content?: string },
    hash: string,
    done: () => void,
  ): Promise<void> {
    const file = `${this.#prefix}${input.path}`;
    const author = seats.length === 1 ? seats[0] : undefined;
    const seatId = author ?? syncing;
    const answer = await this.#platform.call(
      tool,
      {
        ...input,
        path: file,
        ...(author === undefined ? { authorAmong: [...seats] } : {}),
        folderHolds: this.#holds.get(input.path),
      },
      seatId,
    );
    if (answer.ok) {
      done();
      const written = writtenSchema.safeParse(answer.body);
      if (written.success) this.#holds.set(input.path, written.data.version);
      const who =
        author ??
        (seats.length > 1 ? `no author (${seats.join(" or ")})` : "no author");
      this.#log(
        `   ${who}: ${tool === "write_file" ? "new version of" : "deleted"} ${file}`,
      );
      return;
    }
    const refusal = refusalSchema.safeParse(answer.body);
    if (!refusal.success) {
      throw new Error(
        `${tool} of ${file} failed with status ${String(answer.status)}`,
      );
    }
    if (ALREADY_SO.has(refusal.data.error.code)) {
      done();
      return;
    }
    this.#once(
      `refused\0${seatId}\0${file}\0${hash}`,
      `   (the platform refused ${tool} of ${file} for ${seatId}: ${refusal.data.error.message}; the file stays as it is)`,
    );
  }
}
