import { createHash, randomUUID } from "node:crypto";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

async function packageVersion(appFolder: string, name: string) {
  const file = path.join(appFolder, "node_modules", name, "package.json");
  const manifest: unknown = JSON.parse(await readFile(file, "utf8"));
  if (
    typeof manifest !== "object" ||
    manifest === null ||
    !("version" in manifest)
  ) {
    throw new Error(`${file} has no version.`);
  }
  return String(manifest.version);
}

/** The cache key. It changes when the migrations, or the packages that apply and dump them, change. */
async function schemaKey(appFolder: string, migrationsFolder: string) {
  const hash = createHash("sha256");
  for (const name of ["@electric-sql/pglite", "drizzle-orm"]) {
    hash.update(`${name}@${await packageVersion(appFolder, name)}\0`);
  }
  const files = (
    await readdir(migrationsFolder, { recursive: true, withFileTypes: true })
  )
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(migrationsFolder, path.join(entry.parentPath, entry.name)),
    )
    .sort();
  for (const file of files) {
    hash.update(`${file}\0`);
    hash.update(await readFile(path.join(migrationsFolder, file)));
    hash.update("\0");
  }
  return hash.digest("hex").slice(0, 16);
}

async function migrateNewDataDir(migrationsFolder: string) {
  const client = new PGlite();
  await migrate(drizzle({ client }), { migrationsFolder });
  const dataDir = await client.dumpDataDir("none");
  await client.close();
  return dataDir;
}

function isMissing(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/**
 * The data directory of an empty, migrated database of the app that holds
 * `migrationsFolder`. It is cached in the app's `node_modules/.cache`, so only
 * the first run after the migrations change pays for running them. Call it
 * from the app's Vitest `globalSetup`: otherwise each worker that finds no
 * cached database migrates its own, all at the same time.
 */
export async function loadMigratedDataDir(
  migrationsFolder: string,
): Promise<Blob> {
  const appFolder = path.dirname(migrationsFolder);
  const cacheFolder = path.join(appFolder, "node_modules", ".cache", "test-db");
  const file = path.join(
    cacheFolder,
    `${await schemaKey(appFolder, migrationsFolder)}.tar`,
  );
  try {
    return new Blob([await readFile(file)]);
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
  const dataDir = await migrateNewDataDir(migrationsFolder);
  await mkdir(cacheFolder, { recursive: true });
  // Other test workers can write the same file at the same time. Write to a
  // file with a unique name and then rename it, because a rename replaces the
  // file in one step.
  const temporary = `${file}.${randomUUID()}.tmp`;
  await writeFile(temporary, new Uint8Array(await dataDir.arrayBuffer()));
  await rename(temporary, file);
  for (const stale of await readdir(cacheFolder)) {
    if (stale.endsWith(".tar") && stale !== path.basename(file)) {
      await rm(path.join(cacheFolder, stale), { force: true });
    }
  }
  return dataDir;
}
