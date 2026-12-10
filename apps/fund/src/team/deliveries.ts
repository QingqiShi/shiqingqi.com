import {
  emptyDelivered,
  type SavedDeliveries,
  type DeliveryFile,
} from "./delivery-file.ts";
import type { Delivered } from "./types.ts";

const KINDS = ["positions", "orders", "decisions"] as const;

function add(into: Delivered, from: Delivered): void {
  for (const kind of KINDS) {
    const target: Set<number | string> = into[kind];
    for (const item of from[kind]) target.add(item);
  }
}

function remove(from: Delivered, items: Delivered): void {
  for (const kind of KINDS) {
    const target: Set<number | string> = from[kind];
    for (const item of items[kind]) target.delete(item);
  }
}

/**
 * Tracks what was delivered to each agent, in two scopes. `session` covers
 * this runner process and the agent's own agent session, and decides what
 * goes into the agent's turns. `day` covers today across every runner
 * process, is kept on disk, and decides whether something is still waiting
 * for the agent.
 */
export class Deliveries {
  readonly #session = new Map<string, Delivered>();
  #saved: SavedDeliveries = { delivered: new Map(), started: new Set() };
  #file: DeliveryFile | undefined;

  load(file: DeliveryFile): void {
    this.#file = file;
    this.#saved = file.load();
  }

  /** True when an agent started its day on an earlier runner process. */
  get resumed(): boolean {
    return this.#saved.started.size > 0;
  }

  started(agentId: string): boolean {
    return this.#saved.started.has(agentId);
  }

  start(agentId: string): void {
    this.#saved.started.add(agentId);
  }

  session(agentId: string): Delivered {
    const delivered = this.#session.get(agentId) ?? emptyDelivered();
    this.#session.set(agentId, delivered);
    return delivered;
  }

  day(agentId: string): Delivered {
    const delivered = this.#saved.delivered.get(agentId) ?? emptyDelivered();
    this.#saved.delivered.set(agentId, delivered);
    return delivered;
  }

  add(agentId: string, delivered: Delivered): void {
    add(this.session(agentId), delivered);
    add(this.day(agentId), delivered);
  }

  takeBack(agentId: string, delivered: Delivered): void {
    remove(this.session(agentId), delivered);
    remove(this.day(agentId), delivered);
  }

  /** Saves what was delivered to each agent today, except what `running` returns for that agent. It never rejects: it tells `log` when the save fails. */
  save(
    running: (agentId: string) => Delivered | undefined,
    log: (line: string) => void,
  ): Promise<void> {
    if (this.#file === undefined) return Promise.resolve();
    const delivered = new Map<string, Delivered>();
    for (const [agentId, day] of this.#saved.delivered) {
      const kept = emptyDelivered();
      add(kept, day);
      const skip = running(agentId);
      if (skip !== undefined) remove(kept, skip);
      delivered.set(agentId, kept);
    }
    return this.#file
      .save({ delivered, started: this.#saved.started })
      .catch((error: unknown) => {
        log(
          `   (the record of what was delivered to each agent could not be saved: ${error instanceof Error ? error.message : String(error)})`,
        );
      });
  }
}
