import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { writeAtomically } from "#src/research/research-file.ts";
import type { TeamFolders } from "./team-folders.ts";
import type { Delivered } from "./types.ts";

const deliveredSchema = z.object({
  positions: z.array(z.number()),
  orders: z.array(z.string()),
  decisions: z.array(z.string()),
});
const savedDeliveriesSchema = z.object({
  teamSession: z.string(),
  delivered: z.record(z.string(), deliveredSchema),
  started: z.array(z.string()),
});

export interface SavedDeliveries {
  /** For each agent, what was delivered to it in the team session. */
  delivered: Map<string, Delivered>;
  /** The agents whose first turn of the team session ended well. */
  started: Set<string>;
}

export function emptyDelivered(): Delivered {
  return { positions: new Set(), orders: new Set(), decisions: new Set() };
}

/**
 * What was delivered to each agent in the team session, by message log
 * position and order id, in `agents/deliveries-<key>.json`, which no agent
 * can read, so that a resumed team session knows what still waits for each
 * agent. A file of another team session (a database started again) counts
 * as none.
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

  load(): SavedDeliveries {
    const saved: SavedDeliveries = { delivered: new Map(), started: new Set() };
    if (!existsSync(this.#file)) return saved;
    const read = savedDeliveriesSchema.safeParse(
      JSON.parse(readFileSync(this.#file, "utf8")),
    );
    if (!read.success || read.data.teamSession !== this.#teamSessionId)
      return saved;
    for (const [agent, delivered] of Object.entries(read.data.delivered)) {
      saved.delivered.set(agent, {
        positions: new Set(delivered.positions),
        orders: new Set(delivered.orders),
        decisions: new Set(delivered.decisions),
      });
    }
    for (const agent of read.data.started) saved.started.add(agent);
    return saved;
  }

  /** Writes the saved; writes in a row keep only the newest. */
  save(saved: SavedDeliveries): Promise<void> {
    this.#next = `${JSON.stringify({
      teamSession: this.#teamSessionId,
      delivered: Object.fromEntries(
        [...saved.delivered].map(([agent, delivered]) => [
          agent,
          {
            positions: [...delivered.positions].toSorted((a, b) => a - b),
            orders: [...delivered.orders].toSorted(),
            decisions: [...delivered.decisions].toSorted(),
          },
        ]),
      ),
      started: [...saved.started],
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
