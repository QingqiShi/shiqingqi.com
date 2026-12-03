import { tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { EMPTY_BODY } from "#src/fund/record/empty-body.ts";
import { addressProblem, noLongerWithFund } from "./address-problem.ts";
import { answer, type ToolAnswer } from "./answer.ts";
import {
  cannotBegin,
  cannotEnd,
  CHAIR_NO_PRIVATE_MESSAGES,
  couldNotSpeak,
  didNotSpeak,
  END_ALONE,
  handsLine,
  lullLine,
  MEETING_ENDED,
  NO_MEETING,
  NO_PRIVATE_MESSAGES,
  NOT_YOUR_FLOOR,
  notSpokenYet,
  NOTHING_TO_SAY,
} from "./meeting-rules.ts";
import { colleagueLine, type TeamSeat } from "./roster.ts";
import type {
  Floor,
  Hand,
  Meeting,
  RoomHost,
  SeatTool,
  Turn,
} from "./types.ts";

/**
 * The meeting: who has the floor and whose hands are up. A meeting begins
 * when the chair speaks, spans as many of its turns as it takes, and ends
 * when the chair ends it. Only the chair and the colleague it calls on
 * speak, and no one sends a private message.
 */
export class Room {
  readonly #host: RoomHost;
  /**
   * The meeting that is on. It begins and ends as its first speech and its
   * end are queued for the record, so that it agrees with the order of the
   * record.
   */
  #meeting: Meeting | undefined;
  #floor: Floor | undefined;

  constructor(host: RoomHost) {
    this.#host = host;
  }

  get meetingOn(): boolean {
    return this.#meeting !== undefined;
  }

  get floorHeld(): boolean {
    return this.#floor !== undefined;
  }

  /** True when a hand is up that the chair was not told of at the start of a turn. */
  get untoldHand(): boolean {
    return (
      this.#meeting?.hands.some((hand) => hand.toldIn === undefined) ?? false
    );
  }

  /** Why the seat cannot send a private message now; undefined when it can. */
  messageProblem(seat: TeamSeat): string | undefined {
    if (!this.meetingOn) return undefined;
    return seat.role === "pm" ? CHAIR_NO_PRIVATE_MESSAGES : NO_PRIVATE_MESSAGES;
  }

  /**
   * The session of the chair's turn has ended well, and its note is queued
   * for the record next. The meeting ends here when everyone had heard
   * everything, the chair did not speak and nothing is left that would
   * refuse its end, so that a meeting always ends, and in a one-seat run,
   * where no colleague can take a turn.
   */
  async chairDone(turn: Turn): Promise<void> {
    if (!this.meetingOn) return;
    const over = turn.lull && !turn.spoke && this.#endProblem() === undefined;
    if (!this.#host.alone() && !over) return;
    this.#host.log(`   the meeting ends: no one has more to say`);
    this.#host.addDue(this.#chair().id, "meetingEnded");
    await this.#end();
  }

  /** The chair went down or the run stopped: the meeting, if one is on, ends where it was. */
  cut(): void {
    if (this.meetingOn) this.#over(true);
  }

  #floorOf(seatId: string): Floor | undefined {
    return this.#floor?.seat === seatId ? this.#floor : undefined;
  }

  /** True when the seat has the floor and was not shown it yet. */
  floorWaits(seatId: string): boolean {
    const floor = this.#floorOf(seatId);
    return floor !== undefined && floor.shownIn === undefined;
  }

  /** For the chair's turn: who has the floor and has not spoken, so that a hand that goes up meanwhile does not read as a free floor. */
  holderLine(turn: Turn): string | undefined {
    if (this.#floor === undefined || turn.seat.role !== "pm") return undefined;
    return notSpokenYet(this.#host.roster.nameOf(this.#floor.seat));
  }

  floorShown(turn: Turn): void {
    if (this.#floor?.seat !== turn.seat.id) return;
    this.#floor.shownIn = turn;
    this.#host.event("floor", turn.seat.id, { shown: true });
  }

  /**
   * For a seat that was not told yet how the meeting works, with what it is
   * shown now of it: the speech at `positions`, the floor. `before` is the
   * first of that speech, undefined when there is only the floor. It counts
   * as shown only with `take`.
   */
  rulesFor(
    seatId: string,
    positions: readonly number[],
    floor: boolean,
  ): { before: number | undefined; take: (turn: Turn) => void } | undefined {
    const meeting = this.#meeting;
    if (
      meeting === undefined ||
      seatId === this.#chair().id ||
      meeting.told.has(seatId)
    ) {
      return undefined;
    }
    const from = meeting.from ?? Number.POSITIVE_INFINITY;
    const before = positions.find((position) => position >= from);
    if (before === undefined && !floor) return undefined;
    return {
      before,
      take: (turn) => {
        meeting.told.set(seatId, turn);
      },
    };
  }

  /** What the turn is told of the hands up; the chair counts as told with `take`. */
  handsFor(turn: Turn): { line: string; take: () => void } | undefined {
    const hands = this.#meeting?.hands;
    if (hands === undefined) return undefined;
    const names = hands.map(({ seat }) => this.#host.roster.nameOf(seat));
    if (!turn.lull && names.length === 0) return undefined;
    return {
      line: turn.lull ? lullLine(names) : handsLine(names),
      take: () => {
        if (turn.seat.role !== "pm") return;
        for (const hand of hands) hand.toldIn ??= turn;
      },
    };
  }

  /** The turn failed: its seat is told again of the floor and the hands, and how the meeting works when this turn showed it. */
  giveBack(turn: Turn): void {
    if (this.#floor?.shownIn === turn) this.#floor.shownIn = undefined;
    const meeting = this.#meeting;
    if (meeting === undefined) return;
    for (const hand of meeting.hands) {
      if (hand.toldIn === turn) hand.toldIn = undefined;
    }
    if (meeting.told.get(turn.seat.id) === turn) {
      meeting.told.delete(turn.seat.id);
    }
  }

  /** A turn ended that was shown the floor: if its seat still holds it, it did not speak. */
  floorUnused(turn: Turn): void {
    if (this.#floor?.shownIn !== turn) return;
    this.#floorReturns(turn.seat.id, didNotSpeak(turn.seat));
  }

  /** The seat went down: if it holds the floor, the floor returns to the chair. */
  seatDown(seat: TeamSeat): void {
    this.#floorReturns(seat.id, couldNotSpeak(seat));
  }

  /** The seat was let go: its hand drops, and if it holds the floor, the floor returns to the chair. */
  left(seat: Pick<TeamSeat, "id" | "name">): void {
    this.#dropHand(seat.id);
    this.#floorReturns(seat.id, noLongerWithFund(seat));
  }

  #floorReturns(seatId: string, line: string): void {
    if (this.#floor?.seat !== seatId) return;
    this.#floor = undefined;
    this.#host.log(`   ${seatId} had the floor and did not speak`);
    this.#host.event("floor_unused", seatId);
    this.#host.tellChair(line);
  }

  /** The floor goes to `next`, whoever held it; a holder called on again keeps it as it is. */
  #giveFloor(next: TeamSeat): void {
    const host = this.#host;
    const holder = this.#floor?.seat;
    if (holder === next.id) return;
    this.#floor = undefined;
    const gone = !host.roster.has(next.id);
    if (gone || host.down(next.id)) {
      if (holder !== undefined) host.event("floor_unused", holder);
      host.tellChair(gone ? noLongerWithFund(next) : couldNotSpeak(next));
      return;
    }
    this.#floor = { seat: next.id };
    host.event("floor", next.id, { given: true });
  }

  #dropHand(seatId: string): void {
    const meeting = this.#meeting;
    if (meeting === undefined) return;
    meeting.hands = meeting.hands.filter((hand) => hand.seat !== seatId);
  }

  #handUp(seatId: string): Hand | undefined {
    return this.#meeting?.hands.find((hand) => hand.seat === seatId);
  }

  /** The meeting is over: hands drop, the floor is void, messages work again, and the others are told with their next thing. */
  #over(cut: boolean): void {
    this.#floor = undefined;
    this.#meeting = undefined;
    const chair = this.#chair();
    for (const seat of this.#host.roster.seats) {
      if (seat.id !== chair.id) this.#host.addDue(seat.id, "meetingEnded");
    }
    this.#host.event("meeting_end", chair.id, { cut });
  }

  async #end(): Promise<void> {
    this.#over(false);
    await this.#host.say(
      this.#chair().id,
      "meeting_end",
      EMPTY_BODY.meeting_end,
      {},
    );
  }

  #chair(): TeamSeat {
    return this.#host.roster.chair();
  }

  #toTable(seatId: string): { toSeats: string[]; toEveryone: true } {
    return {
      toSeats: this.#host.roster.seats
        .filter((other) => other.id !== seatId)
        .map((other) => other.id),
      toEveryone: true,
    };
  }

  /** Why the chair cannot begin a meeting now: a colleague is at work, or its report was not read. */
  #beginProblem(): string | undefined {
    const host = this.#host;
    if (host.alone()) return undefined;
    const atWork = host.atWork();
    const unread = host.unreadReports();
    if (atWork.length + unread.length === 0) return undefined;
    const { nameOf } = host.roster;
    return cannotBegin(atWork.map(nameOf), unread.map(nameOf));
  }

  /** Why the chair cannot end the meeting now: someone is not done with it, or the chair was not told of something. */
  #endProblem(): string | undefined {
    const host = this.#host;
    if (host.alone()) return undefined;
    const unfinished = host.unfinished();
    const untold = this.untoldHand || host.chairWaits();
    if (unfinished.length === 0 && !untold) return undefined;
    return cannotEnd(unfinished.map(host.roster.nameOf), untold);
  }

  async #chairSpeaks(
    chair: TeamSeat,
    message: string,
    next: TeamSeat | undefined,
  ): Promise<ToolAnswer> {
    const host = this.#host;
    const problem = this.meetingOn ? undefined : this.#beginProblem();
    if (problem !== undefined) {
      host.log(`   ${chair.id} cannot begin a meeting yet`);
      return answer(problem, true);
    }
    const queued: Promise<void>[] = [];
    if (this.#meeting === undefined) {
      this.#meeting = { hands: [], from: undefined, told: new Map() };
      host.event("meeting_start", chair.id);
      queued.push(
        host.say(chair.id, "meeting_start", EMPTY_BODY.meeting_start, {}),
      );
    }
    const meeting = this.#meeting;
    const turn = host.current(chair.id);
    if (turn !== undefined) turn.spoke = true;
    host.log(
      `   ${chair.id} speaks${next === undefined ? "" : ` and gives the floor to ${next.id}`}`,
    );
    queued.push(
      host.say(
        chair.id,
        "said",
        message,
        this.#toTable(chair.id),
        ({ position }) => {
          meeting.from ??= position;
          if (next === undefined || host.alone()) return;
          if (this.#meeting === meeting) this.#giveFloor(next);
        },
      ),
    );
    await Promise.all(queued);
    return answer("Said.");
  }

  async #chairEnds(chair: TeamSeat): Promise<ToolAnswer> {
    if (!this.meetingOn) return answer(NO_MEETING, true);
    const problem = this.#endProblem();
    if (problem !== undefined) {
      this.#host.log(`   ${chair.id} cannot end the meeting yet`);
      return answer(problem, true);
    }
    this.#host.log(`   ${chair.id} ends the meeting`);
    await this.#end();
    return answer(MEETING_ENDED);
  }

  speak(seat: TeamSeat): SeatTool {
    return tool(
      "speak",
      "Speaks to the whole team at a meeting, once the portfolio manager has given you the floor. Everyone hears what you say at the start of their next turn, and the floor returns to the portfolio manager. At a meeting, only what you say through this tool is heard.",
      { message: z.string().min(1) },
      async ({ message }) => {
        const shownIn = this.#floorOf(seat.id)?.shownIn;
        if (shownIn === undefined || shownIn !== this.#host.current(seat.id)) {
          this.#host.log(`   ${seat.id} tries to speak without the floor`);
          return answer(NOT_YOUR_FLOOR, true);
        }
        this.#floor = undefined;
        this.#dropHand(seat.id);
        this.#host.log(`   ${seat.id} speaks`);
        await this.#host.say(seat.id, "said", message, this.#toTable(seat.id));
        return answer("Said.");
      },
    );
  }

  chairSpeak(chair: TeamSeat, others: readonly TeamSeat[]): SeatTool {
    return tool(
      "speak",
      `Addresses the whole team: this is how you hold a meeting. Your first message begins it, only when no colleague is at work and you have been shown their reports; a refusal names who it waits for. Everyone hears what you say at the start of their next turn, and a colleague who wants to speak raises a hand. To give a colleague the floor, put their id in next: only they can speak, once, and a later next takes it from a colleague who has not spoken yet. The result comes at once and says nothing of the others: end your turn to hear them. Your next turn starts when a hand goes up, when the colleague with the floor has spoken or has not, or when everyone has heard what was said. The meeting goes on over your turns. Messages are refused while it is on. You end it with end: true and nothing else; that is refused while a colleague is still listening or at work, or there is something that you have not been told of. The meeting also ends when you are told that everyone has heard what was said and end that turn without speaking. At a meeting, only what you say through this tool is heard; nothing else you write is shown to anyone. Your colleagues: ${others.map(colleagueLine).join("; ")}.`,
      {
        message: z.string().min(1).optional(),
        next: z.string().min(1).optional(),
        end: z.boolean().optional(),
      },
      async ({ message, next, end = false }) => {
        if (end) {
          if (message !== undefined || next !== undefined) {
            return answer(END_ALONE, true);
          }
          return this.#chairEnds(chair);
        }
        if (message === undefined) return answer(NOTHING_TO_SAY, true);
        const roster = this.#host.roster;
        const problem =
          next === undefined
            ? undefined
            : addressProblem(roster, chair.id, [next]);
        if (problem !== undefined) return answer(problem, true);
        return this.#chairSpeaks(
          chair,
          message,
          next === undefined ? undefined : roster.find(next),
        );
      },
    );
  }

  raiseHand(seat: TeamSeat): SeatTool {
    return tool(
      "raise_hand",
      "Raises your hand at a meeting to show that you want to speak. Everyone sees it, and the portfolio manager decides whom to call on. Your hand stays up until you have spoken or you lower it.",
      {},
      async () => {
        const meeting = this.#meeting;
        // A turn that runs on after its seat was let go is at no meeting.
        if (meeting === undefined || !this.#host.roster.has(seat.id)) {
          return answer(NO_MEETING, true);
        }
        if (this.#handUp(seat.id)) return answer("Your hand is up.");
        this.#host.log(`   ${seat.id} raises a hand`);
        meeting.hands = [...meeting.hands, { seat: seat.id }];
        await this.#host.say(seat.id, "hand", EMPTY_BODY.hand, {});
        return answer("Raised.");
      },
    );
  }

  lowerHand(seat: TeamSeat): SeatTool {
    return tool("lower_hand", "Lowers your hand.", {}, async () => {
      if (!this.meetingOn) return answer(NO_MEETING, true);
      if (!this.#handUp(seat.id)) return answer("Your hand is not up.");
      this.#host.log(`   ${seat.id} lowers a hand`);
      this.#dropHand(seat.id);
      await this.#host.say(seat.id, "hand_down", EMPTY_BODY.hand_down, {});
      return answer("Lowered.");
    });
  }
}
