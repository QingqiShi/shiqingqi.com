import { orderAction } from "./agent-tools.ts";
import type { Deliveries } from "./deliveries.ts";
import type { Roster, TeamAgent } from "./roster.ts";
import type { RunnerEvents } from "./runner-events.ts";
import type { ServerClient } from "./server-client.ts";
import { pendingNoticesOnResume } from "./sign-off-request.ts";
import type { TurnMessages } from "./turn-messages.ts";

interface OrderPendingNoticesDeps {
  roster: Roster;
  messages: TurnMessages;
  runnerEvents: () => RunnerEvents;
  poke: () => void;
}

/**
 * Adds a pending notice after an order tool call. After a proposal the risk
 * officer gets a sign-off request, and after an approval or a veto the PM
 * gets the sign-off result. A notice starts its agent's turn when the agent
 * is idle.
 */
export class OrderPendingNotices {
  readonly #deps: OrderPendingNoticesDeps;
  readonly #waiting = new Set<string>();

  constructor(deps: OrderPendingNoticesDeps) {
    this.#deps = deps;
  }

  /** The orders waiting for the risk officer, as far as this runner process knows. */
  get waiting(): ReadonlySet<string> {
    return this.#waiting;
  }

  /**
   * Called at the start of a runner process. When the team session resumes,
   * this adds a sign-off request for the risk officer if an order proposed
   * in the session is waiting for the risk officer and was not delivered to
   * it. It adds the sign-off result for the PM if a decision was not
   * delivered to the PM.
   */
  async open(server: ServerClient, delivered: Deliveries): Promise<void> {
    const { roster, messages } = this.#deps;
    const pm = roster.pm().id;
    const risk = roster.risk().id;
    const pending = await pendingNoticesOnResume(
      server,
      pm,
      delivered.day(risk).orders,
      delivered.day(pm).decisions,
    );
    for (const id of pending.waiting) this.#waiting.add(id);
    if (pending.signOff) messages.addPendingNotice(risk, "signOff");
    if (pending.signOffResult) messages.addPendingNotice(pm, "signOffResult");
  }

  after(agent: TeamAgent, name: string, input: unknown, body: unknown): void {
    const { roster, messages, runnerEvents, poke } = this.#deps;
    const done = orderAction(name, input, body);
    if (done === undefined) return;
    runnerEvents().event("order", agent.id, done);
    if (done.action === "proposed") {
      this.#waiting.add(done.order);
      const risk = roster.risk().id;
      messages.addPendingNotice(risk, "signOff");
      poke();
    } else {
      this.#waiting.delete(done.order);
    }
    if (done.action === "approved" || done.action === "vetoed") {
      const pm = roster.pm().id;
      messages.addPendingNotice(pm, "signOffResult");
      poke();
    }
  }
}
