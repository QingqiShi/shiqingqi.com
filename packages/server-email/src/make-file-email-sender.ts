import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { Email, EmailSender } from "./types.ts";

const mailFileSchema = z.object({
  to: z.string(),
  subject: z.string(),
  text: z.string(),
  html: z.string(),
}) satisfies z.ZodType<Email>;

/** Writes each email as a JSON file in `dir` and sends nothing. For dev and tests, which read the files back with `readMailFolder`. */
export function makeFileEmailSender(dir: string): EmailSender {
  return {
    async send(email) {
      await mkdir(dir, { recursive: true });
      const order = process.hrtime.bigint().toString().padStart(20, "0");
      const file = path.join(dir, `${order}-${randomUUID()}.json`);
      const unfinishedFile = `${file}.tmp`;
      await writeFile(unfinishedFile, JSON.stringify(email));
      await rename(unfinishedFile, file);
    },
  };
}

/** Every email in the mail folder, oldest first. Empty when the mail folder does not exist. */
export async function readMailFolder(dir: string): Promise<Email[]> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  return Promise.all(
    names
      .filter((name) => name.endsWith(".json"))
      .sort()
      .map(async (name) =>
        mailFileSchema.parse(
          JSON.parse(await readFile(path.join(dir, name), "utf8")),
        ),
      ),
  );
}
