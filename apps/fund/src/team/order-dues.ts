import type { Roster, TeamSeat } from "./roster.ts";
import { orderAction } from "./seat-tools.ts";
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
  poke: (seatId: string) => void;
}

export class OrderDues {
  readonly #deps: OrderDuesDeps;

  constructor(deps: OrderDuesDeps) {
    this.#deps = deps;
  }

  after(seat: TeamSeat, name: string, input: unknown, body: unknown): void {
    const { roster, messages, timeline, poke } = this.#deps;
    const done = orderAction(name, input, body);
    if (done === undefined) return;
    timeline().event("order", seat.id, done);
    if (done.action === "proposed") {
      const risk = roster.risk().id;
      messages.addDue(risk, "signOff");
      poke(risk);
    }
    if (done.action === "approved" || done.action === "vetoed") {
      const chair = roster.chair().id;
      messages.addDue(chair, "signOffResult");
      poke(chair);
    }
  }
}
