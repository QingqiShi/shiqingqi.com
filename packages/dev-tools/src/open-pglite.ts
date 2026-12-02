import { readFile, rename } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

async function dataDirMajor(dataDir: string): Promise<string | null> {
  try {
    return (await readFile(path.join(dataDir, "PG_VERSION"), "utf8")).trim();
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

async function pgliteMajor(): Promise<string> {
  const probe = await PGlite.create();
  try {
    const { rows } = await probe.query<{ server_version_num: string }>(
      "SHOW server_version_num",
    );
    const versionNum = Number(rows[0]?.server_version_num);
    return String(Math.floor(versionNum / 10_000));
  } finally {
    await probe.close();
  }
}

/**
 * Opens PGlite on the data directory, or in memory without one. PostgreSQL
 * cannot open a data directory that another major version made, so such a
 * directory is moved aside to `<dataDir>-pg<major>` and a new one starts in
 * its place.
 */
export async function openPglite(dataDir?: string): Promise<PGlite> {
  if (dataDir === undefined) return PGlite.create();
  try {
    return await PGlite.create(dataDir);
  } catch (error) {
    const major = await dataDirMajor(dataDir);
    if (major === null || major === (await pgliteMajor())) throw error;
    const asideDir = `${dataDir}-pg${major}`;
    await rename(dataDir, asideDir);
    console.warn(
      `${dataDir} is a PostgreSQL ${major} database, which this PGlite cannot open. It is now ${asideDir}, and a new database starts in its place.`,
    );
    return PGlite.create(dataDir);
  }
}
