/**
 * Uploads the recordings of `public/recordings` over those that the home page
 * shows: `vercel env run -e development -- pnpm recordings:upload [project…]`.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { put } from "@vercel/blob";

const FOLDER = path.resolve(import.meta.dirname, "../public/recordings");
const NAME = /^(.+)-(?:en|zh)-(?:light|dark)\.(?:mp4|jpg)$/;

async function main() {
  const token = process.env.RECORDINGS_READ_WRITE_TOKEN;
  if (!token) throw new Error("RECORDINGS_READ_WRITE_TOKEN is not set.");
  const only = process.argv.slice(2);
  const files = (await readdir(FOLDER)).filter((file) => {
    const project = NAME.exec(file)?.[1];
    return project && (only.length === 0 || only.includes(project));
  });
  await Promise.all(
    files.map(async (file) =>
      put(file, await readFile(path.join(FOLDER, file)), {
        access: "public",
        allowOverwrite: true,
        cacheControlMaxAge: 60 * 60,
        token,
      }),
    ),
  );
  console.log(`Uploaded ${String(files.length)} files.`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
