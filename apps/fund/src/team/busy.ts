import { busy } from "./new-turn.ts";
import type { Roster } from "./roster.ts";
import type { Turn } from "./types.ts";
import type { UnavailableAgents } from "./unavailable-agents.ts";
import type { QueuedLine } from "./undelivered.ts";

/** What `Busy` reads from the team. */
interface BusyHost {
  roster: Roster;
  current: (agentId: string) => Turn | undefined;
  unavailable: UnavailableAgents;
  /** The lines queued for the message log that are not in it yet. */
  queued: () => Iterable<QueuedLine>;
  /** True when something is waiting that would start a turn of work for the agent. */
  wantsWork: (agentId: string) => boolean;
}

/**
 * Tells which agents are busy. An agent becomes busy when something that
 * starts a turn of work is queued to it or waiting for it. It stays busy
 * until what it wrote at the end of that turn is in the message log. An
 * unavailable agent is not busy, unless the PM has sent it a private message
 * since it became unavailable.
 */
export class Busy {
  readonly #host: BusyHost;

  constructor(host: BusyHost) {
    this.#host = host;
  }

  /** The PM's colleagues who are busy. */
  colleagues(): string[] {
    const pm = this.#host.roster.pm().id;
    return this.#host.roster.agents
      .map((agent) => agent.id)
      .filter((id) => id !== pm && this.#isBusy(id));
  }

  #isBusy(agentId: string): boolean {
    const { roster, current, unavailable, queued, wantsWork } = this.#host;
    const turn = current(agentId);
    if (busy(turn)) return true;
    const sent = [...queued()].some(
      ({ agent, kind, toAgents }) =>
        kind === "private_message" &&
        toAgents.includes(agentId) &&
        (!unavailable.has(agentId) || agent === roster.pm().id),
    );
    if (sent) return true;
    // The turn that a private message of the PM started uses up that call.
    const called =
      turn === undefined || turn.closed
        ? unavailable.called(agentId)
        : undefined;
    return called ?? wantsWork(agentId);
  }
}
