import type { TeamAgent } from "./roster.ts";
import type { MessageLogLine } from "./undelivered.ts";

/** What the portfolio manager is told when a colleague's turn failed in every attempt. */
export function agentUnavailableLine(
  agent: TeamAgent,
  reason: string,
  attempts: number,
): string {
  return `The ${agent.name} is unavailable: a technical problem stopped their work ${String(attempts)} times in a row (${reason}). They stay out until you send them a private message again, which is their next try.`;
}

/**
 * The agents whose turn failed in every attempt. An unavailable agent starts
 * its next turn only when a private message from the PM arrives after the
 * agent became unavailable.
 */
export class UnavailableAgents {
  readonly #unavailable = new Map<
    string,
    { reason: string; called: boolean }
  >();

  has(agentId: string): boolean {
    return this.#unavailable.has(agentId);
  }

  /** Undefined when the agent is not unavailable. Otherwise true when the PM has sent it a private message since. */
  called(agentId: string): boolean | undefined {
    return this.#unavailable.get(agentId)?.called;
  }

  went(agentId: string, reason: string): void {
    this.#unavailable.set(agentId, { reason, called: false });
  }

  /** A turn of the agent succeeded. */
  back(agentId: string): void {
    this.#unavailable.delete(agentId);
  }

  /** An entry was delivered. A private message from the PM marks each agent it is addressed to as called. */
  delivered(line: MessageLogLine, pmId: string): void {
    if (line.kind !== "private_message" || line.agent !== pmId) return;
    for (const agentId of line.toAgents) {
      const unavailable = this.#unavailable.get(agentId);
      if (unavailable !== undefined) unavailable.called = true;
    }
  }

  /** A turn of the agent starts. It uses up the private message that called the agent. */
  starting(agentId: string): void {
    const unavailable = this.#unavailable.get(agentId);
    if (unavailable !== undefined) unavailable.called = false;
  }

  unsolved(): { agentId: string; reason: string }[] {
    return [...this.#unavailable].map(([agentId, { reason }]) => ({
      agentId,
      reason,
    }));
  }
}
