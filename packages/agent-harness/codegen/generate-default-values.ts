import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

const PACKAGE = path.resolve(import.meta.dirname, "..");
const APPS = path.resolve(PACKAGE, "../../apps");
const OUTPUT = path.join(PACKAGE, "src/_generated/default-values.json");

/** The values in `apps/<app>/agents/<agent>/<key>.md`, by agent and key. */
async function valuesOf(app: string): Promise<[string, [string, string][]][]> {
  const folder = path.join(APPS, app, "agents");
  const files = await readdir(folder, { recursive: true }).catch(() => []);
  const byAgent = Map.groupBy(
    files.filter((file) => file.endsWith(".md")).sort(),
    (file) => file.split(path.sep)[0],
  );
  return Promise.all(
    [...byAgent].map(
      async ([agentId, its]): Promise<[string, [string, string][]]> => [
        agentId,
        await Promise.all(
          its.map(async (file): Promise<[string, string]> => [
            file.slice(0, -".md".length).split(path.sep).slice(1).join("/"),
            (await readFile(path.join(folder, file), "utf8")).trim(),
          ]),
        ),
      ],
    ),
  );
}

const agents = (await Promise.all((await readdir(APPS)).map(valuesOf))).flat();
await mkdir(path.dirname(OUTPUT), { recursive: true });
// The scripts of several apps can run this at the same time, while another
// reads the file. A rename replaces the file in one step.
const temporary = `${OUTPUT}.${String(process.pid)}.tmp`;
const values = Object.fromEntries(
  agents.map(([agentId, its]) => [agentId, Object.fromEntries(its)]),
);
await writeFile(temporary, `${JSON.stringify(values, null, 1)}\n`);
await rename(temporary, OUTPUT);
