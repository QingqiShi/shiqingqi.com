import { createHash } from "node:crypto";
import {
  link,
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { checkPathname } from "./check-pathname.ts";
import { sameEtag } from "./same-etag.ts";
import type { BlobStore, ListedBlob } from "./types.ts";

const LOCK_TRIES = 200;
const LOCK_PAUSE_MS = 10;

function isCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

function etagOf(bytes: Uint8Array): string {
  return `"${createHash("sha256").update(bytes).digest("hex").slice(0, 32)}"`;
}

async function readOrNull(file: string): Promise<Uint8Array | null> {
  try {
    return new Uint8Array(await readFile(file));
  } catch (error) {
    if (isCode(error, "ENOENT")) return null;
    throw error;
  }
}

/** Runs `work` while it holds `${file}.lock`, which only one process can create at a time. */
async function locked<T>(file: string, work: () => Promise<T>): Promise<T> {
  const lock = `${file}.lock`;
  for (let tries = 0; ; tries++) {
    try {
      const handle = await open(lock, "wx");
      await handle.close();
      break;
    } catch (error) {
      if (!isCode(error, "EEXIST") || tries >= LOCK_TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, LOCK_PAUSE_MS));
    }
  }
  try {
    return await work();
  } finally {
    await rm(lock, { force: true });
  }
}

/**
 * A `BlobStore` in a folder, for a development server and tests: each
 * pathname is a file under `root`. Its etag is a hash of the file's bytes,
 * and its conditional writes behave as the Vercel store's do.
 */
export function localBlobStore(root: string): BlobStore {
  const base = path.resolve(root);
  const fileOf = (pathname: string) => {
    const file = path.resolve(base, checkPathname(pathname));
    if (!file.startsWith(`${base}${path.sep}`)) {
      throw new Error(`Not a blob pathname: ${JSON.stringify(pathname)}`);
    }
    return file;
  };
  const partialOf = (file: string) =>
    `${file}.${String(process.pid)}.${String(Date.now())}.${Math.random().toString(36).slice(2)}.partial`;
  const writePartial = async (file: string, bytes: Uint8Array) => {
    await mkdir(path.dirname(file), { recursive: true });
    const partial = partialOf(file);
    await writeFile(partial, bytes);
    return partial;
  };
  return {
    async put(pathname, bytes) {
      const file = fileOf(pathname);
      await rename(await writePartial(file, bytes), file);
    },
    async get(pathname) {
      return readOrNull(fileOf(pathname));
    },
    async delete(pathnames) {
      await Promise.all(
        pathnames.map((pathname) => rm(fileOf(pathname), { force: true })),
      );
    },
    async create(pathname, bytes) {
      const file = fileOf(pathname);
      const partial = await writePartial(file, bytes);
      try {
        await link(partial, file);
        return { etag: etagOf(bytes) };
      } catch (error) {
        if (isCode(error, "EEXIST")) return null;
        throw error;
      } finally {
        await rm(partial, { force: true });
      }
    },
    async replace(pathname, bytes, etag) {
      const file = fileOf(pathname);
      await mkdir(path.dirname(file), { recursive: true });
      return locked(file, async () => {
        const current = await readOrNull(file);
        if (current === null || !sameEtag(etagOf(current), etag)) return null;
        await rename(await writePartial(file, bytes), file);
        return { etag: etagOf(bytes) };
      });
    },
    async read(pathname, ifNoneMatch) {
      const bytes = await readOrNull(fileOf(pathname));
      if (bytes === null) return null;
      const etag = etagOf(bytes);
      return ifNoneMatch !== undefined && sameEtag(etag, ifNoneMatch)
        ? { bytes: null, etag }
        : { bytes, etag };
    },
    async list(prefix) {
      if (!prefix.endsWith("/")) throw new Error("A prefix ends with /.");
      const dir = fileOf(prefix.slice(0, -1));
      let names: string[];
      try {
        names = await readdir(dir, { recursive: true });
      } catch (error) {
        if (isCode(error, "ENOENT")) return [];
        throw error;
      }
      const listed: ListedBlob[] = [];
      for (const name of names.toSorted()) {
        if (name.endsWith(".partial") || name.endsWith(".lock")) continue;
        const file = path.join(dir, name);
        const info = await stat(file).catch(() => null);
        if (info === null || !info.isFile()) continue;
        const bytes = await readOrNull(file);
        if (bytes === null) continue;
        listed.push({
          pathname: `${prefix}${name.split(path.sep).join("/")}`,
          size: info.size,
          etag: etagOf(bytes),
        });
      }
      return listed;
    },
  };
}
