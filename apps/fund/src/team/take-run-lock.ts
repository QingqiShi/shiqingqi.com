import { execFileSync } from "node:child_process";
import {
  closeSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeSync,
} from "node:fs";
import path from "node:path";

const LOCK_FILE = "run.lock";

/** How long a lock file may stay empty or unreadable while the run that made it writes it. */
const WRITE_GRACE_MS = 5000;

function errorCode(error: unknown): unknown {
  return error instanceof Error && "code" in error ? error.code : undefined;
}

/**
 * When the process `pid` started, as `ps` says it; undefined when no such
 * process lives. The daily job and a shell ask with other locales and time
 * zones, and `ps` writes the time in those, so it is asked in one of each.
 */
export function processStart(pid: number): string | undefined {
  try {
    const started = execFileSync("ps", ["-o", "lstart=", "-p", String(pid)], {
      encoding: "utf8",
      env: { ...process.env, LC_ALL: "C", LANG: "C", TZ: "UTC" },
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return started === "" ? undefined : started;
  } catch {
    return undefined;
  }
}

/** What the lock file says; undefined when there is no file, null when it cannot be read. */
function readHolder(file: string): string | null | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch (error) {
    return errorCode(error) === "ENOENT" ? undefined : null;
  }
}

function holderLine(pid: number, started: string): string {
  return `${String(pid)} ${started}`;
}

function olderThanGrace(file: string, now: number): boolean {
  try {
    return now - statSync(file).mtimeMs > WRITE_GRACE_MS;
  } catch {
    return false;
  }
}

/**
 * Moves a stale lock out of the way, and only that one: a lock that a
 * run made since it was read goes back, and the caller gives way.
 */
function removeStale(file: string, stale: string | null): boolean {
  const aside = `${file}.${String(process.pid)}.stale`;
  try {
    renameSync(file, aside);
  } catch (error) {
    if (errorCode(error) === "ENOENT") return true;
    throw error;
  }
  const moved = readHolder(aside);
  if (moved === stale || (stale === null && moved === null)) {
    rmSync(aside, { force: true });
    return true;
  }
  try {
    linkSync(aside, file);
  } catch {
    // A third run has made the file again: its lock stands.
  }
  rmSync(aside, { force: true });
  return false;
}

export interface RunLock {
  /** True while the lock file still names this run. */
  isMine: () => boolean;
  /** Gives the lock up; it removes the file only while this run holds it. */
  release: () => void;
}

/**
 * Takes the team folder's lock for the length of a run, or gives null when
 * a live run holds it. The lock file names the process of its run by its id
 * and its start time, because an id is used again once its process has
 * died; a lock whose process no longer lives is taken over, and so is a
 * file left empty or unreadable for longer than a run takes to write it.
 */
export function takeRunLock(
  root: string,
  {
    pid = process.pid,
    startOf = processStart,
    now = Date.now,
  }: {
    pid?: number;
    startOf?: (pid: number) => string | undefined;
    now?: () => number;
  } = {},
): RunLock | null {
  mkdirSync(root, { recursive: true });
  const file = path.join(root, LOCK_FILE);
  const mine = holderLine(pid, startOf(pid) ?? "");
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const fd = openSync(file, "wx");
      writeSync(fd, mine);
      closeSync(fd);
      const isMine = () => readHolder(file) === mine;
      return {
        isMine,
        release: () => {
          if (isMine()) rmSync(file, { force: true });
        },
      };
    } catch (error) {
      if (errorCode(error) !== "EEXIST") throw error;
    }
    const holder = readHolder(file);
    if (holder === undefined) continue;
    const [id, ...started] = holder?.split(" ") ?? [];
    const holderPid = Number(id);
    if (holder === null || holder === "" || !Number.isInteger(holderPid)) {
      if (!olderThanGrace(file, now())) return null;
    } else {
      const lives = startOf(holderPid);
      if (lives !== undefined && lives === started.join(" ")) return null;
    }
    if (!removeStale(file, holder)) return null;
  }
  return null;
}
