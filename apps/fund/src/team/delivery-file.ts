import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { writeAtomically } from "#src/research/research-file.ts";
import type { TeamFolders } from "./team-folders.ts";

const savedSchema = z.object({
  teamSession: z.string(),
  started: z.array(z.string()),
});

/**
 * Stores which agents have started their work in the team session, so that
 * a resumed team session tells them that it resumes. The file is
 * `agents/deliveries-<key>.json`, which no agent can read. Its name comes
 * from when it also held what was delivered to each agent. A file from
 * another team session (after the database was started again) is treated
 * as empty.
 */
export class DeliveryFile {
  readonly #file: string;
  readonly #teamSessionId: string;
  #writing: Promise<void> = Promise.resolve();
  #next: string | undefined;

  constructor(folders: TeamFolders, key: string, teamSessionId: string) {
    this.#file = path.join(folders.agents, `deliveries-${key}.json`);
    this.#teamSessionId = teamSessionId;
  }

  load(): Set<string> {
    if (!existsSync(this.#file)) return new Set();
    const read = savedSchema.safeParse(
      JSON.parse(readFileSync(this.#file, "utf8")),
    );
    if (!read.success || read.data.teamSession !== this.#teamSessionId)
      return new Set();
    return new Set(read.data.started);
  }

  /** Writes `started` to the file. When several saves queue up, only the newest is written. */
  save(started: ReadonlySet<string>): Promise<void> {
    this.#next = `${JSON.stringify({
      teamSession: this.#teamSessionId,
      started: [...started],
    })}\n`;
    const write = this.#writing.then(async () => {
      const body = this.#next;
      this.#next = undefined;
      if (body !== undefined) {
        await writeAtomically(this.#file, body, new Date());
      }
    });
    this.#writing = write.catch(() => {});
    return write;
  }
}
