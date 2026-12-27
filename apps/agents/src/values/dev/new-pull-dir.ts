import path from "node:path";

/** Holds one folder for each `values:pull`, with one Markdown file for each value. */
const PULLS_DIR = path.resolve(import.meta.dirname, "../../../.agents-values");

/** The file in such a folder with the values as they were read, which `values:migration` compares the Markdown files with. */
export const PULLED_FILE = "pulled.json";

export function newPullDir(): string {
  return path.join(PULLS_DIR, new Date().toISOString().replace(/\W/g, ""));
}
