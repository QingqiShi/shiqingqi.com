import type { PlatformClient } from "./platform-client.ts";
import type { Roster, TeamSeat } from "./roster.ts";
import { orderAction } from "./seat-tools.ts";
import type { ShownMarks } from "./shown-marks.ts";
import { duesOnResume } from "./sign-off-request.ts";
import type { Timeline } from "./timeline.ts";
import type { TurnMessages } from "./turn-messages.ts";

/**
 * What an order action of the program's tools makes due: a proposal the
 * risk officer's sign-off request, an approval or a veto the chair's
 * result. Each starts the seat's turn when it is idle.
 */
interface OrderDuesDeps {
  roster: Roster;
  messages: TurnMessages;
  timeline: () => Timeline;
  poke: () => void;
}

export class OrderDues {
  readonly #deps: OrderDuesDeps;
  readonly #waiting = new Set<string>();

  constructor(deps: OrderDuesDeps) {
    this.#deps = deps;
  }

  /** The orders that wait for the risk officer, as this run knows. */
  get waiting(): ReadonlySet<string> {
    return this.#waiting;
  }

  /**
   * The start of a run. When the session carries on, an order proposed in it
   * that waits for the risk officer and that it was not shown is due to it,
   * and a decision the chair was not shown is due to the chair.
   */
  async open(platform: PlatformClient, shown: ShownMarks): Promise<void> {
    const { roster, messages } = this.#deps;
    const chair = roster.chair().id;
    const risk = roster.risk().id;
    const due = await duesOnResume(
      platform,
      chair,
      shown.day(risk).orders,
      shown.day(chair).decisions,
    );
    for (const id of due.waiting) this.#waiting.add(id);
    if (due.signOff) messages.addDue(risk, "signOff");
    if (due.signOffResult) messages.addDue(chair, "signOffResult");
  }

  after(seat: TeamSeat, name: string, input: unknown, body: unknown): void {
    const { roster, messages, timeline, poke } = this.#deps;
    const done = orderAction(name, input, body);
    if (done === undefined) return;
    timeline().event("order", seat.id, done);
    if (done.action === "proposed") {
      this.#waiting.add(done.order);
      const risk = roster.risk().id;
      messages.addDue(risk, "signOff");
      poke();
    } else {
      this.#waiting.delete(done.order);
    }
    if (done.action === "approved" || done.action === "vetoed") {
      const chair = roster.chair().id;
      messages.addDue(chair, "signOffResult");
      poke();
    }
  }
}
