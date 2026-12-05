import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { checkPathname } from "./check-pathname.ts";
import type { BlobStore } from "./types.ts";

/** A `BlobStore` in a folder, for a development server and tests: each pathname is a file under `root`. */
export function localBlobStore(root: string): BlobStore {
  const fileOf = (pathname: string) => {
    const file = path.resolve(root, checkPathname(pathname));
    if (!file.startsWith(`${path.resolve(root)}${path.sep}`)) {
      throw new Error(`Not a blob pathname: ${JSON.stringify(pathname)}`);
    }
    return file;
  };
  return {
    async put(pathname, bytes) {
      const file = fileOf(pathname);
      await mkdir(path.dirname(file), { recursive: true });
      const partial = `${file}.${String(process.pid)}.${String(Date.now())}.partial`;
      await writeFile(partial, bytes);
      await rename(partial, file);
    },
    async get(pathname) {
      try {
        return new Uint8Array(await readFile(fileOf(pathname)));
      } catch (error) {
        if (
          error instanceof Error &&
          "code" in error &&
          error.code === "ENOENT"
        ) {
          return null;
        }
        throw error;
      }
    },
    async delete(pathnames) {
      await Promise.all(
        pathnames.map((pathname) => rm(fileOf(pathname), { force: true })),
      );
    },
  };
}
