import { z } from "zod";
import type { FolderReader } from "./file-sync.ts";
import { runHostScript, type SandboxAgent } from "./run-in-sandbox.ts";
import { agentPrivateDir, type TeamFolders } from "./team-folders.ts";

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

const LIST = String.raw`
import hashlib, json, os, stat, sys
root, limit = sys.argv[1], int(sys.argv[2])
out = []
for folder, dirs, names in os.walk(root, followlinks=False):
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
print(json.dumps(out))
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
    if item.get("deleted"):
        try:
            fd = os.open(full, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        except OSError:
            continue
        with os.fdopen(fd, "rb") as f:
            info = os.fstat(f.fileno())
            if not stat.S_ISREG(info.st_mode):
                continue
            if hashlib.sha256(f.read()).hexdigest() not in item["staleSha256s"]:
                continue
            try:
                now = os.lstat(full)
                if (now.st_dev, now.st_ino) != (info.st_dev, info.st_ino):
                    continue
                os.unlink(full)
            except OSError:
                continue
        written.append(item["path"])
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

const listSchema = z.array(
  z.object({
    path: z.string(),
    size: z.number(),
    sha256: z.string().nullable(),
    mtimeMs: z.number(),
  }),
);
const readSchema = z.record(z.string(), z.string());
const restoredSchema = z.array(z.string());

/** Runs a script of this module on a folder: `runHostScript`, which runs it in the sandbox, or a test's stand-in. */
export type HostScriptRunner = typeof runHostScript;

/** A folder that the host reaches only through the sandbox: the team's, or one agent's own. */
interface Place {
  dir: string;
  name: string;
  /** The agent whose own folder it is; the scripts then run with that agent's read access. */
  as?: SandboxAgent;
  runScript: HostScriptRunner;
}

function teamPlace(
  folders: TeamFolders,
  runScript: HostScriptRunner = runHostScript,
): Place {
  return { dir: folders.files, name: "the team's files", runScript };
}

function ownPlace(
  folders: TeamFolders,
  agent: SandboxAgent,
  runScript: HostScriptRunner = runHostScript,
): Place {
  return {
    dir: agentPrivateDir(folders, agent.id),
    name: `${agent.id}'s own folder`,
    as: agent,
    runScript,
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
  const result = await place.runScript(folders, script, {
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

function list(folders: TeamFolders, place: Place): Promise<ListedFile[]> {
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

/** A file from the server to write into a folder. */
export interface RestoredFile {
  path: string;
  content: string;
  /** The server's number of this version. */
  version?: number;
  /**
   * Set when the user set the file back to an earlier version: the sha256
   * of each version that the folder may still hold. A file in the folder
   * whose content has one of these hashes is overwritten.
   */
  staleSha256s?: readonly string[];
}

/**
 * A file that the user deleted on the server. A folder whose copy has the
 * content of one of its earlier versions (`staleSha256s`) loses the copy.
 */
export interface DeletedFile {
  path: string;
  deleted: true;
  version?: number;
  staleSha256s: readonly string[];
}

function restore(
  folders: TeamFolders,
  place: Place,
  files: readonly (RestoredFile | DeletedFile)[],
): Promise<string[]> {
  if (files.length === 0) return Promise.resolve([]);
  return run(folders, place, "restore", RESTORE, restoredSchema, {
    stdin: JSON.stringify(files),
    write: true,
  });
}

/**
 * Lists the regular files of the team's folder with their size and hash,
 * from inside the sandbox. Links and anything that is not a regular file
 * are left out.
 */
export function listTeamFiles(folders: TeamFolders): Promise<ListedFile[]> {
  return list(folders, teamPlace(folders));
}

/**
 * Reads files of the team's folder from inside the sandbox, as bytes. The
 * answer leaves out a path that is a link, is not a regular file, no longer
 * exists or is larger than `MAX_VERSIONED_BYTES`.
 */
export function readTeamFiles(
  folders: TeamFolders,
  paths: readonly string[],
): Promise<Map<string, Buffer>> {
  return read(folders, teamPlace(folders), paths);
}

/**
 * Writes files into the team's folder from inside the sandbox: each file
 * that is not there yet, and each file with `staleSha256s` whose copy in
 * the folder still has one of those hashes. It removes a `DeletedFile`
 * whose copy is a regular file with one of its `staleSha256s`. It
 * overwrites and removes nothing else. Returns the paths it wrote or
 * removed.
 */
export function restoreTeamFiles(
  folders: TeamFolders,
  files: readonly (RestoredFile | DeletedFile)[],
): Promise<string[]> {
  return restore(folders, teamPlace(folders), files);
}

/** Like `listTeamFiles`, for the own folder of `agent`, with that agent's read access. */
export function listOwnFiles(
  folders: TeamFolders,
  agent: SandboxAgent,
): Promise<ListedFile[]> {
  return list(folders, ownPlace(folders, agent));
}

/** Like `readTeamFiles`, for the own folder of `agent`, with that agent's read access. */
export function readOwnFiles(
  folders: TeamFolders,
  agent: SandboxAgent,
  paths: readonly string[],
): Promise<Map<string, Buffer>> {
  return read(folders, ownPlace(folders, agent), paths);
}

/** Like `restoreTeamFiles`, for the own folder of `agent`. It writes only there. */
export function restoreOwnFiles(
  folders: TeamFolders,
  agent: SandboxAgent,
  files: readonly (RestoredFile | DeletedFile)[],
): Promise<string[]> {
  return restore(folders, ownPlace(folders, agent), files);
}

/** A folder as the sync of versions reads it, and the restore of the server's files into it (`restoreTeamFiles`). */
export interface SandboxedFolder extends FolderReader {
  restore: (
    files: readonly (RestoredFile | DeletedFile)[],
  ) => Promise<string[]>;
}

function sandboxed(folders: TeamFolders, place: Place): SandboxedFolder {
  return {
    list: () => list(folders, place),
    read: (paths) => read(folders, place, paths),
    restore: (files) => restore(folders, place, files),
  };
}

/** The team's folder, reached through the sandbox. */
export function sandboxedFolder(
  folders: TeamFolders,
  runScript?: HostScriptRunner,
): SandboxedFolder {
  return sandboxed(folders, teamPlace(folders, runScript));
}

/** The own folder of `agent`, reached through the sandbox as that agent. */
export function sandboxedOwnFolder(
  folders: TeamFolders,
  agent: SandboxAgent,
  runScript?: HostScriptRunner,
): SandboxedFolder {
  return sandboxed(folders, ownPlace(folders, agent, runScript));
}
