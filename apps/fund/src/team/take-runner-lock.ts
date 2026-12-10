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

const LOCK_FILE = "runner.lock";
/** The lock file of an earlier version of the runner, from before `runner.lock`. That runner may still be running. */
const OLD_LOCK_FILE = "run.lock";

/** How long a new lock file may stay empty or unreadable while the runner process that created it writes into it. */
const WRITE_GRACE_MS = 5000;

function errorCode(error: unknown): unknown {
  return error instanceof Error && "code" in error ? error.code : undefined;
}

/**
 * The start time of the process `pid`, as `ps` prints it. Undefined when no
 * such process is running. The scheduled job and a shell have different
 * locales and time zones, and `ps` prints the time in them, so this asks
 * with the locale C and the time zone UTC.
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

/** The text of the lock file. Undefined when there is no file, and null when it cannot be read. */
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
 * Removes a stale lock, and only that lock. When another runner process
 * created a new lock after the caller read the old one, this puts the new
 * lock back and returns false, and the caller gives way.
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
    // A third runner process has created the file again, so its lock stands.
  }
  rmSync(aside, { force: true });
  return false;
}

function heldByLiveProcess(
  file: string,
  startOf: (pid: number) => string | undefined,
): boolean {
  const [id, ...started] = readHolder(file)?.split(" ") ?? [];
  const holderPid = Number(id);
  return (
    Number.isInteger(holderPid) &&
    holderPid > 0 &&
    startOf(holderPid) === started.join(" ")
  );
}

export interface RunnerLock {
  /** True while the lock file still names this runner process. */
  isMine: () => boolean;
  /** Releases the lock. It removes the file only while this runner process holds it. */
  release: () => void;
}

/**
 * Takes the team folder's lock for the whole runner process. Returns null
 * when a live runner process holds the lock, or when a live runner of an
 * earlier version holds `run.lock`. The lock file names its runner process
 * by process id and start time, because the operating system reuses a
 * process id after its process has died. A lock whose process has died is
 * taken over. So is a lock file that stays empty or unreadable for longer
 * than a runner process needs to write it.
 */
export function takeRunnerLock(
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
): RunnerLock | null {
  mkdirSync(root, { recursive: true });
  if (heldByLiveProcess(path.join(root, OLD_LOCK_FILE), startOf)) return null;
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
