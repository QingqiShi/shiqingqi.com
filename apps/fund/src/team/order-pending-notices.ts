import { orderAction } from "./agent-tools.ts";
import type { Deliveries } from "./deliveries.ts";
import type { Roster, TeamAgent } from "./roster.ts";
import type { RunnerEvents } from "./runner-events.ts";
import type { ServerClient } from "./server-client.ts";
import { pendingNoticesOnResume } from "./sign-off-request.ts";
import type { TurnMessages } from "./turn-messages.ts";

/**
 * The pending notice that an order action of the program's tools adds: for
 * a proposal, the risk officer's sign-off request; for an approval or a
 * veto, the PM's sign-off result. Each starts the agent's turn when it is
 * idle.
 */
interface OrderPendingNoticesDeps {
  roster: Roster;
  messages: TurnMessages;
  runnerEvents: () => RunnerEvents;
  poke: () => void;
}

export class OrderPendingNotices {
  readonly #deps: OrderPendingNoticesDeps;
  readonly #waiting = new Set<string>();

  constructor(deps: OrderPendingNoticesDeps) {
    this.#deps = deps;
  }

  /** The orders that wait for the risk officer, as this runner process knows. */
  get waiting(): ReadonlySet<string> {
    return this.#waiting;
  }

  /**
   * The start of a runner process. When the team session resumes, an order
   * proposed in it that waits for the risk officer and that was not
   * delivered to the risk officer is a pending notice for it, and a decision
   * that was not delivered to the PM is a pending notice for the PM.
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
