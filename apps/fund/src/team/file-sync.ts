import { createHash } from "node:crypto";
import { z } from "zod";
import type { RunnerToolName } from "#src/fund/runner/runner-tool-inputs.ts";
import { MAX_VERSIONED_BYTES, type ListedFile } from "./sandboxed-folder.ts";
import type { ServerAnswer } from "./server-client.ts";

/** What the sync reaches the server with: `ServerClient` or a test's stand-in. */
export interface FileServer {
  call: (
    tool: Extract<RunnerToolName, "write_file" | "delete_file">,
    input: unknown,
    agentId: string,
  ) => Promise<ServerAnswer>;
}

/** A file as the server holds it, with the number of its version when the server gave it. */
export interface ServerFile {
  path: string;
  /** The sha256 of the content, as UTF-8. */
  sha256: string;
  /** Left out when the folder held this content as the server read it. */
  content?: string;
  version?: number;
}

/** How the sync reads a folder: through the sandbox, or a test's stand-in. */
export interface FolderReader {
  list: () => Promise<ListedFile[]>;
  read: (paths: readonly string[]) => Promise<Map<string, Buffer>>;
}

const writtenSchema = z.object({ version: z.number() });
const deniedSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

/** Denials that mean the server already holds what the folder holds. */
const ALREADY_SO = new Set(["same_content", "file_deleted", "no_such_file"]);

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

const utf8 = new TextDecoder("utf-8", { fatal: true });

/** The content as text, or undefined when it is not UTF-8 or has a NUL character, which the server denies. */
function asText(bytes: Buffer): string | undefined {
  try {
    const text = utf8.decode(bytes);
    return text.includes("\u0000") ? undefined : text;
  } catch {
    return undefined;
  }
}

/** What the sync knows of when a file changed. */
export interface FileChange {
  /** When the file last changed; undefined for a deleted file. */
  mtimeMs: number | undefined;
  /**
   * The folder agreed with the server on this file at this time, and the
   * change came later; undefined when the file differed before this runner
   * process.
   */
  since: number | undefined;
  /** The sync saw the change at this time. */
  until: number;
}

/**
 * The agents that can have made a file's change, or undefined to leave the
 * change for a later sync. When exactly one agent can have made it, that
 * agent is the author. With none or several, the version has no author: the
 * runner does not guess one.
 */
export type AuthorOf = (
  path: string,
  change: FileChange,
) => readonly string[] | undefined;

export interface FileSyncOptions {
  /** Prepended to a path in the folder to make the server's path, such as `private/pm/`. */
  prefix?: string;
  /** Paths of the folder that the server does not keep. */
  ignore?: (path: string) => boolean;
  /** The host's clock, which a test replaces. */
  now?: () => number;
}

/**
 * Documents and code get versions. Data files that an agent saves beside
 * them stay in the folder only, which keeps the database small.
 */
const DATA_FILE =
  /(^|\/)__pycache__\/|\.(json|jsonl|ndjson|csv|tsv|xml|parquet|feather|pkl|pickle|npy|npz|sqlite|db|gz|zip|pyc)$/i;

/**
 * Keeps the server's versions of one folder's files in step with the folder
 * that the agents write to. For each change it finds, it writes a version as
 * the agent whose call or turn the change followed.
 */
export class FileSync {
  readonly #folder: FolderReader;
  readonly #server: FileServer;
  readonly #log: (line: string) => void;
  readonly #prefix: string;
  readonly #ignore: (path: string) => boolean;
  /** The hash of each file as the server holds it; undefined until `start`. */
  #known: Map<string, string> | undefined;
  /** The server's version that the folder holds of each file, when the folder had that version at `start` or the sync wrote it. */
  readonly #holds = new Map<string, number>();
  readonly #heldAtStart = new Set<string>();
  /** The server's files that the folder did not have after the restore; they are not deleted. */
  readonly #unrestored = new Set<string>();
  /** Keys of what the sync already logged and left alone, so that each is logged once. */
  readonly #passed = new Set<string>();
  /** The files that differed from the server's before this runner process, with their hash then (null: not in the folder). */
  readonly #differedAtStart = new Map<string, string | null>();
  /** For each changed file, when the last listing started that came before the sync first saw the change. */
  readonly #changedSince = new Map<string, number>();
  /** When the last listing started. */
  #listedAt = 0;
  readonly #now: () => number;
  #queue: Promise<void> = Promise.resolve();

  constructor(
    folder: FolderReader,
    server: FileServer,
    log: (line: string) => void,
    { prefix = "", ignore = () => false, now = Date.now }: FileSyncOptions = {},
  ) {
    this.#folder = folder;
    this.#server = server;
    this.#log = log;
    this.#prefix = prefix;
    this.#ignore = ignore;
    this.#now = now;
  }

  /** The server's files that belong to this folder, by their path in the folder. */
  #own(files: readonly ServerFile[]): ServerFile[] {
    return files.flatMap((file) => {
      if (!file.path.startsWith(this.#prefix)) return [];
      const path = file.path.slice(this.#prefix.length);
      return this.#ignore(path) ? [] : [{ ...file, path }];
    });
  }

  async #listed(): Promise<ListedFile[]> {
    return (await this.#folder.list()).filter(
      (file) => !this.#ignore(file.path),
    );
  }

  /** The sha256 of each file of the folder that the server can keep, by the server's path. */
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
   * Starts from the files that the server holds when the team session opens,
   * after the restore. It takes only the files under its prefix. A server
   * file that is still not in the folder is logged, and is not deleted on
   * the server. That happens when a link or a folder holds its name, or when
   * another file has the same name apart from its case. A file that differs
   * from the server's now was changed before this runner process, so no
   * command of this runner process is its author.
   */
  async start(files: readonly ServerFile[]): Promise<void> {
    const own = this.#own(files);
    this.#listedAt = this.#now();
    const listed = new Map(
      (await this.#listed()).map((file) => [file.path, file.sha256]),
    );
    this.#unrestored.clear();
    for (const file of own) {
      if (listed.has(file.path)) continue;
      this.#unrestored.add(file.path);
      this.#log(
        `   (${this.#prefix}${file.path} is on the server but could not be written into the folder; it is not deleted)`,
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

  /** True when the folder had the file as the server held it at `start`. `path` is the server's path. */
  heldAtStart(path: string): boolean {
    return (
      path.startsWith(this.#prefix) &&
      this.#heldAtStart.has(path.slice(this.#prefix.length))
    );
  }

  /**
   * Compares the folder with what the server holds, then writes or deletes
   * versions. The author is the one agent that `authorOf` gives for a change
   * (by default `agentId`). When it gives none or several, the version has
   * no author. It never throws: a failure is logged, and the next sync tries
   * again.
   */
  sync(agentId: string, authorOf: AuthorOf = () => [agentId]): Promise<void> {
    const next = this.#queue.then(() => this.#sync(agentId, authorOf));
    this.#queue = next.catch(() => {});
    return next.catch((error: unknown) => {
      this.#log(
        `   (the team's files could not be compared with the server's: ${error instanceof Error ? error.message : String(error)})`,
      );
    });
  }

  #once(key: string, line: string): void {
    if (this.#passed.has(key)) return;
    this.#passed.add(key);
    this.#log(line);
  }

  /** When the file was last seen as the server holds it, in this runner process. */
  #since(file: string, hash: string | null, listedBefore: number) {
    if (this.#differedAtStart.get(file) === hash) return undefined;
    this.#differedAtStart.delete(file);
    const since = this.#changedSince.get(file) ?? listedBefore;
    this.#changedSince.set(file, since);
    return since;
  }

  async #sync(agentId: string, authorOf: AuthorOf): Promise<void> {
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
      const agents = authorOf(file.path, {
        mtimeMs: file.mtimeMs,
        since: this.#since(file.path, file.sha256, listedBefore),
        until,
      });
      if (agents === undefined) continue;
      const as = agents.length === 1 ? agents[0] : agentId;
      if (this.#passed.has(`denied\0${as}\0${file.path}\0${file.sha256}`))
        continue;
      changed.set(file.path, agents);
    }
    const contents = await this.#folder.read([...changed.keys()]);
    for (const [file, bytes] of contents) {
      const agents = changed.get(file);
      if (agents === undefined) continue;
      const hash = sha256(bytes);
      const content = asText(bytes);
      if (content === undefined) {
        this.#once(
          `binary\0${file}\0${hash}`,
          `   (${this.#prefix}${file} is not text: it stays in the folder with no version)`,
        );
        continue;
      }
      await this.#apply(
        agentId,
        agents,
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
      if (present.has(file) || this.#unrestored.has(file)) continue;
      const agents = authorOf(file, {
        mtimeMs: undefined,
        since: this.#since(file, null, listedBefore),
        until,
      });
      if (agents === undefined) continue;
      const as = agents.length === 1 ? agents[0] : agentId;
      if (this.#passed.has(`denied\0${as}\0${file}\0deleted`)) continue;
      await this.#apply(
        agentId,
        agents,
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
   * Writes the change as the one agent in `agents`. With none or several, the
   * call is made as the syncing agent and names the candidates in
   * `authorAmong`, and the server gives the version no author.
   */
  async #apply(
    syncing: string,
    agents: readonly string[],
    tool: "write_file" | "delete_file",
    input: { path: string; content?: string },
    hash: string,
    done: () => void,
  ): Promise<void> {
    const file = `${this.#prefix}${input.path}`;
    const author = agents.length === 1 ? agents[0] : undefined;
    const agentId = author ?? syncing;
    const answer = await this.#server.call(
      tool,
      {
        ...input,
        path: file,
        ...(author === undefined ? { authorAmong: [...agents] } : {}),
        folderHolds: this.#holds.get(input.path),
      },
      agentId,
    );
    if (answer.ok) {
      done();
      const written = writtenSchema.safeParse(answer.body);
      if (written.success) this.#holds.set(input.path, written.data.version);
      const who =
        author ??
        (agents.length > 1
          ? `no author (${agents.join(" or ")})`
          : "no author");
      this.#log(
        `   ${who}: ${tool === "write_file" ? "new version of" : "deleted"} ${file}`,
      );
      return;
    }
    const denied = deniedSchema.safeParse(answer.body);
    if (!denied.success) {
      throw new Error(
        `${tool} of ${file} failed with status ${String(answer.status)}`,
      );
    }
    if (ALREADY_SO.has(denied.data.error.code)) {
      done();
      return;
    }
    this.#once(
      `denied\0${agentId}\0${input.path}\0${hash}`,
      `   (the server denied ${tool} of ${file} for ${agentId}: ${denied.data.error.message}; the file stays as it is)`,
    );
  }
}
