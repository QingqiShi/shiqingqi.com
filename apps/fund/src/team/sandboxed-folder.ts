import { z } from "zod";
import type { FolderReader } from "./file-sync.ts";
import { runHostScript, type SandboxSeat } from "./run-in-sandbox.ts";
import { seatPrivateDir, type TeamFolders } from "./team-folders.ts";

/** A file larger than this, in bytes, stays in the folder and gets no version. */
export const MAX_VERSIONED_BYTES = 256 * 1024;

export interface ListedFile {
  /** Relative to the folder, `/` separated. */
  path: string;
  size: number;
  /** The sha256 of the content; null for a file larger than `MAX_VERSIONED_BYTES`. */
  sha256: string | null;
  /** When the file last changed, in milliseconds since the epoch. */
  mtimeMs: number;
}

/**
 * The regular files of a folder, and the folders left out because they
 * hold an installed or derived environment, which a seat builds again:
 * a Python virtual environment (it holds `pyvenv.cfg`), a cache
 * (`CACHEDIR.TAG`), a folder that pip installed packages into (it holds a
 * `*.dist-info` folder, as `site-packages` does), and any `node_modules`,
 * `__pycache__` or `.git`.
 */
export interface Listing {
  files: ListedFile[];
  /** Relative to the folder, `/` separated. */
  skipped: string[];
}

export const LIST = String.raw`
import hashlib, json, os, stat, sys
root, limit = sys.argv[1], int(sys.argv[2])
out = []
skipped = []
for folder, dirs, names in os.walk(root, followlinks=False):
    if folder != root and (
        os.path.basename(folder) in ("node_modules", "__pycache__", ".git")
        or "pyvenv.cfg" in names
        or "CACHEDIR.TAG" in names
        or any(d.endswith(".dist-info") for d in dirs)
    ):
        skipped.append(os.path.relpath(folder, root).replace(os.sep, "/"))
        dirs[:] = []
        continue
    for name in names:
        full = os.path.join(folder, name)
        try:
            info = os.lstat(full)
        except OSError:
            continue
        if not stat.S_ISREG(info.st_mode):
            continue
        rel = os.path.relpath(full, root).replace(os.sep, "/")
        if info.st_size > limit:
            out.append({"path": rel, "size": info.st_size, "sha256": None, "mtimeMs": info.st_mtime_ns // 1000000})
            continue
        try:
            fd = os.open(full, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        except OSError:
            continue
        with os.fdopen(fd, "rb") as f:
            if not stat.S_ISREG(os.fstat(f.fileno()).st_mode):
                continue
            body = f.read(limit + 1)
        out.append({"path": rel, "size": len(body), "sha256": hashlib.sha256(body).hexdigest() if len(body) <= limit else None, "mtimeMs": info.st_mtime_ns // 1000000})
print(json.dumps({"files": out, "skipped": skipped}))
`;

const READ = String.raw`
import base64, json, os, stat, sys
root, limit = sys.argv[1], int(sys.argv[2])
out = {}
for rel in json.loads(sys.stdin.read()):
    full = os.path.normpath(os.path.join(root, rel))
    if not full.startswith(root + os.sep):
        continue
    try:
        fd = os.open(full, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except OSError:
        continue
    with os.fdopen(fd, "rb") as f:
        if not stat.S_ISREG(os.fstat(f.fileno()).st_mode):
            continue
        body = f.read(limit + 1)
    if len(body) <= limit:
        out[rel] = base64.b64encode(body).decode("ascii")
print(json.dumps(out))
`;

const RESTORE = String.raw`
import hashlib, json, os, stat, sys
root = sys.argv[1]
written = []
for item in json.loads(sys.stdin.read()):
    full = os.path.normpath(os.path.join(root, item["path"]))
    if not full.startswith(root + os.sep):
        continue
    if os.path.lexists(full):
        stale = item.get("staleSha256s")
        if not stale:
            continue
        try:
            fd = os.open(full, os.O_RDWR | os.O_NOFOLLOW | os.O_NONBLOCK)
        except OSError:
            continue
        with os.fdopen(fd, "r+b") as f:
            if not stat.S_ISREG(os.fstat(f.fileno()).st_mode):
                continue
            if hashlib.sha256(f.read()).hexdigest() not in stale:
                continue
            f.seek(0)
            f.truncate()
            f.write(item["content"].encode("utf-8"))
        written.append(item["path"])
        continue
    try:
        os.makedirs(os.path.dirname(full), exist_ok=True)
        fd = os.open(full, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o644)
    except OSError:
        continue
    with os.fdopen(fd, "wb") as f:
        f.write(item["content"].encode("utf-8"))
    written.append(item["path"])
print(json.dumps(written))
`;

const listSchema = z.object({
  files: z.array(
    z.object({
      path: z.string(),
      size: z.number(),
      sha256: z.string().nullable(),
      mtimeMs: z.number(),
    }),
  ),
  skipped: z.array(z.string()),
});
const readSchema = z.record(z.string(), z.string());
const restoredSchema = z.array(z.string());

/** A folder that the host reaches only through the sandbox: the team's, or one seat's own. */
interface Place {
  dir: string;
  name: string;
  /** The seat whose own folder it is; the scripts then run with that seat's reads. */
  as?: SandboxSeat;
}

function teamPlace(folders: TeamFolders): Place {
  return { dir: folders.files, name: "the team's files" };
}

function ownPlace(folders: TeamFolders, seat: SandboxSeat): Place {
  return {
    dir: seatPrivateDir(folders, seat.id),
    name: `${seat.id}'s own folder`,
    as: seat,
  };
}

async function run<T>(
  folders: TeamFolders,
  place: Place,
  what: string,
  script: string,
  schema: z.ZodType<T>,
  options: { stdin?: string; write?: boolean } = {},
): Promise<T> {
  const result = await runHostScript(folders, script, {
    ...options,
    as: place.as,
    args: [place.dir, String(MAX_VERSIONED_BYTES)],
  });
  if (result.exitCode !== 0) {
    throw new Error(
      `The ${what} of ${place.name} failed${result.timedOut ? " (timed out)" : ""}: ${result.stderr}`,
    );
  }
  return schema.parse(JSON.parse(result.stdout.toString("utf8")));
}

function list(folders: TeamFolders, place: Place): Promise<Listing> {
  return run(folders, place, "listing", LIST, listSchema);
}

async function read(
  folders: TeamFolders,
  place: Place,
  paths: readonly string[],
): Promise<Map<string, Buffer>> {
  if (paths.length === 0) return new Map();
  const bodies = await run(folders, place, "reading", READ, readSchema, {
    stdin: JSON.stringify(paths),
  });
  return new Map(
    Object.entries(bodies).map(([file, body]) => [
      file,
      Buffer.from(body, "base64"),
    ]),
  );
}

/** A file of the platform to write into a folder. */
export interface RestoredFile {
  path: string;
  content: string;
  /** The platform's number of this version. */
  version?: number;
  /**
   * Set for a file that the owner set back to an earlier version: the
   * sha256 of each version that the folder can still hold. A file of the
   * folder with such content is overwritten.
   */
  staleSha256s?: readonly string[];
}

function restore(
  folders: TeamFolders,
  place: Place,
  files: readonly RestoredFile[],
): Promise<string[]> {
  if (files.length === 0) return Promise.resolve([]);
  return run(folders, place, "restore", RESTORE, restoredSchema, {
    stdin: JSON.stringify(files),
    write: true,
  });
}

/**
 * Lists the regular files of the team's folder with their size and hash,
 * from inside the sandbox. Links, anything that is not a regular file and
 * the files of a skipped folder are left out.
 */
export function listTeamFiles(folders: TeamFolders): Promise<Listing> {
  return list(folders, teamPlace(folders));
}

/**
 * Reads files of the team's folder from inside the sandbox, as bytes. A
 * path that is a link, is not a regular file, is gone, or is larger than
 * `MAX_VERSIONED_BYTES` is not in the answer.
 */
export function readTeamFiles(
  folders: TeamFolders,
  paths: readonly string[],
): Promise<Map<string, Buffer>> {
  return read(folders, teamPlace(folders), paths);
}

/**
 * Writes into the team's folder, from inside the sandbox, each file that is
 * not there yet, and each with `staleSha256s` whose file there still has
 * such content. It overwrites nothing else and deletes nothing. Gives the
 * paths it wrote.
 */
export function restoreTeamFiles(
  folders: TeamFolders,
  files: readonly RestoredFile[],
): Promise<string[]> {
  return restore(folders, teamPlace(folders), files);
}

/** As `listTeamFiles`, for the own folder of `seat`, with that seat's reads. */
export function listOwnFiles(
  folders: TeamFolders,
  seat: SandboxSeat,
): Promise<Listing> {
  return list(folders, ownPlace(folders, seat));
}

/** As `readTeamFiles`, for the own folder of `seat`, with that seat's reads. */
export function readOwnFiles(
  folders: TeamFolders,
  seat: SandboxSeat,
  paths: readonly string[],
): Promise<Map<string, Buffer>> {
  return read(folders, ownPlace(folders, seat), paths);
}

/** As `restoreTeamFiles`, for the own folder of `seat`: it writes only there. */
export function restoreOwnFiles(
  folders: TeamFolders,
  seat: SandboxSeat,
  files: readonly RestoredFile[],
): Promise<string[]> {
  return restore(folders, ownPlace(folders, seat), files);
}

/** The team's folder as the sync of versions reads it: through the sandbox. */
export function sandboxedFolder(folders: TeamFolders): FolderReader {
  return {
    list: () => listTeamFiles(folders),
    read: (paths) => readTeamFiles(folders, paths),
  };
}

/** The own folder of `seat` as the sync of versions reads it: through the sandbox, as that seat. */
export function sandboxedOwnFolder(
  folders: TeamFolders,
  seat: SandboxSeat,
): FolderReader {
  return {
    list: () => listOwnFiles(folders, seat),
    read: (paths) => readOwnFiles(folders, seat, paths),
  };
}
