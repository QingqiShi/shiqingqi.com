import { tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { EMPTY_BODY } from "#src/fund/record/empty-body.ts";
import { answer, type ToolAnswer } from "./answer.ts";
import { colleagueLine, type Roster, type TeamSeat } from "./roster.ts";
import type { Timeline } from "./timeline.ts";
import type { Due, Said, SeatTool, Seen, Turn } from "./types.ts";
import {
  fitParts,
  MAX_SPOKEN_BYTES,
  notFittedNote,
  type HeardPart,
  type RecordLine,
  type SpokenKind,
} from "./unheard.ts";

export const FLOOR_LINE = "You have the floor.";
export const MEETING_ENDED = "The meeting has ended.";
export const NO_HANDS = "No hands are raised.";
export const NOT_YOUR_FLOOR =
  "You do not have the floor. Raise your hand, and speak when the portfolio manager calls on you.";
export const NO_MEETING =
  "No meeting is going on. To reach a colleague, send a message.";

/** `Hands up: <Name>, <Name>`, in the order the hands went up. */
export function handsLine(names: readonly string[]): string {
  return `Hands up: ${names.join(", ")}`;
}

/** What the chair is told when the colleague it called on ended its turn and had not spoken. */
export function didNotSpeak(seat: TeamSeat): string {
  return `${seat.name} had the floor and did not speak.`;
}

function couldNotAnswer(seat: TeamSeat): string {
  return `${seat.name} could not answer just now. Carry on without them, or call on them again later.`;
}

/** What a seat is told when it addresses a colleague who was let go. */
export function noLongerWithFund(seat: Pick<TeamSeat, "name">): string {
  return `The ${seat.name} is no longer with the fund.`;
}

/**
 * Why a seat cannot address `ids`, checked against the team now; undefined
 * when every id is a colleague on the team. A tool lists the colleagues of
 * the start of its turn, and a hire or a dismissal can change them since.
 */
export function addressProblem(
  roster: Roster,
  from: string,
  ids: readonly string[],
): string | undefined {
  const gone = ids.flatMap((id) => {
    const seat = roster.find(id);
    return seat !== undefined && roster.gone(id)
      ? [noLongerWithFund(seat)]
      : [];
  });
  if (gone.length > 0) return gone.join(" ");
  const unknown = ids.filter((id) => id === from || !roster.has(id));
  if (unknown.length === 0) return undefined;
  const colleagues = roster.seats.filter((seat) => seat.id !== from);
  return `There is no colleague with the id ${unknown.join(", ")}. Your colleagues: ${colleagues.map(colleagueLine).join("; ")}.`;
}

interface Floor {
  seat: string;
  /** The turn that was shown `You have the floor.`. */
  shownIn?: Turn;
  speaking?: boolean;
  /**
   * What the seat said, `unused` when its turn with the floor ended and it
   * had not spoken, `down` when the seat went down, or `left` when it was
   * let go.
   */
  outcome?: Said | "unused" | "down" | "left";
}

interface Meeting {
  hands: string[];
  chairTurn: Turn | undefined;
}

/** What the room uses of the team. */
export interface RoomHost {
  roster: Roster;
  log: (line: string) => void;
  /** Records an entry and delivers it; `onAdded` runs before it is delivered. */
  say: (
    seatId: string,
    kind: SpokenKind,
    body: string,
    to: { toSeats?: readonly string[]; toEveryone?: boolean },
    onAdded?: (line: RecordLine) => void,
  ) => Promise<Said>;
  until: (check: () => boolean) => Promise<void>;
  notify: () => void;
  current: (seatId: string) => Turn | undefined;
  /** What the seat's session was shown in this run. */
  sessionShown: (seatId: string) => Seen;
  /** True in a one-seat run, where no colleague can take a turn. */
  alone: () => boolean;
  /** True while the seat is down: it takes no turn for speech or the floor. */
  down: (seatId: string) => boolean;
  markShown: (
    seatId: string,
    turn: Turn | undefined,
    positions: number[],
  ) => void;
  addDue: (seatId: string, due: Due) => void;
  dropDue: (seatId: string, due: Due) => void;
  event: Timeline["event"];
  nameOf: (seatId: string) => string;
  /** The path of this session's record file, as the seats see it. */
  recordFile: () => string;
}

/**
 * The meeting: who has the floor and whose hands are up. A meeting begins
 * when the chair speaks and ends with that turn of the chair; only the
 * chair and the colleague it calls on speak.
 */
export class Room {
  readonly #host: RoomHost;
  #meeting: Meeting | undefined;
  #floor: Floor | undefined;
  /** The hands each seat was last shown, so that a change is shown with the next thing. */
  readonly #handsShown = new Map<string, string>();
  #chairSpeaking: Promise<unknown> = Promise.resolve();

  constructor(host: RoomHost) {
    this.#host = host;
  }

  /** True when `turn` is the chair's turn that holds the meeting. */
  heldIn(turn: Turn): boolean {
    return this.#meeting?.chairTurn === turn;
  }

  floorShown(seatId: string, turn: Turn): void {
    if (this.#floor?.seat === seatId) this.#floor.shownIn = turn;
  }

  /**
   * The hands up, for a seat that hears speech now or has not seen them as
   * they are; they count as seen only with `handsSeen(seatId, key)`.
   */
  handsFor(
    seatId: string,
    withSpeech: boolean,
  ): { line: string | undefined; key: string } | undefined {
    if (this.#meeting === undefined) return undefined;
    const up = this.#meeting.hands;
    const key = up.join(",");
    const changed = this.#handsShown.get(seatId) !== key;
    const line =
      up.length === 0 || !(withSpeech || changed)
        ? undefined
        : handsLine(up.map(this.#host.nameOf));
    return { line, key };
  }

  handsSeen(seatId: string, key: string): void {
    if (this.#meeting !== undefined) this.#handsShown.set(seatId, key);
  }

  /** The seat is shown the hands again with the next thing. */
  forgetHands(seatId: string): void {
    this.#handsShown.delete(seatId);
  }

  /**
   * At the end of a turn that held the floor and said nothing with
   * `speak`: nothing was said, and the floor returns to the chair.
   */
  floorUnused(turn: Turn): void {
    const floor = this.#heldBy(turn);
    if (floor === undefined || floor.speaking === true) return;
    floor.outcome = "unused";
    this.#host.log(`   ${turn.seat.id} had the floor and did not speak`);
    this.#host.event("floor_unused", turn.seat.id);
    this.#host.notify();
  }

  /** The seat went down: if it holds the floor, the floor returns to the chair. */
  seatDown(seatId: string): void {
    this.#floorEnds(seatId, "down");
  }

  /** The seat was let go: its hand drops, and if it holds the floor, the floor returns to the chair. */
  left(seatId: string): void {
    this.#dropHand(seatId);
    this.#floorEnds(seatId, "left");
  }

  #floorEnds(seatId: string, outcome: "down" | "left"): void {
    this.#host.dropDue(seatId, "floor");
    const floor = this.#floor;
    if (
      floor === undefined ||
      floor.seat !== seatId ||
      floor.speaking === true ||
      floor.outcome !== undefined
    ) {
      return;
    }
    floor.outcome = outcome;
    this.#host.notify();
  }

  /**
   * The meeting ends with the chair's turn: hands drop, everyone is told
   * with the next thing, and a `speak` that still waits answers that the
   * meeting has ended. `cut` says that a stop of the run ended that turn.
   */
  end(cut: boolean): void {
    if (this.#floor !== undefined) {
      this.#host.dropDue(this.#floor.seat, "floor");
    }
    this.#meeting = undefined;
    this.#floor = undefined;
    this.#handsShown.clear();
    const chair = this.#chair();
    for (const seat of this.#host.roster.seats) {
      if (seat.id !== chair.id) this.#host.addDue(seat.id, "meetingEnded");
    }
    this.#host.event("meeting_end", chair.id, { cut });
    this.#host.notify();
  }

  #heldBy(turn: Turn): Floor | undefined {
    const floor = this.#floor;
    if (
      floor === undefined ||
      floor.seat !== turn.seat.id ||
      floor.shownIn !== turn ||
      floor.outcome !== undefined
    ) {
      return undefined;
    }
    return floor;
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

  #dropHand(seatId: string): void {
    if (this.#meeting === undefined) return;
    this.#meeting.hands = this.#meeting.hands.filter((id) => id !== seatId);
  }

  #markHandsShown(seatId: string): void {
    if (this.#meeting !== undefined) {
      this.#handsShown.set(seatId, this.#meeting.hands.join(","));
    }
  }

  /**
   * The chair speaks to the table. With `next`, that colleague then has the
   * floor; the answer comes when it has spoken, or its turn with the floor
   * has ended, and the room has had its moment to react (`#reacted`). Gives
   * what `next` said, or that it did not speak, and the hands that are up.
   * In a one-seat run no colleague can answer, and neither can a colleague
   * that is down.
   */
  #chairSpeaks(
    chair: TeamSeat,
    message: string,
    next: TeamSeat | undefined,
  ): Promise<ToolAnswer> {
    const speaking = this.#chairSpeaking.then(() =>
      this.#chairSpeaksNow(chair, message, next),
    );
    this.#chairSpeaking = speaking.catch(() => {});
    return speaking;
  }

  async #chairSpeaksNow(
    chair: TeamSeat,
    message: string,
    next: TeamSeat | undefined,
  ): Promise<ToolAnswer> {
    const host = this.#host;
    const turn = host.current(chair.id);
    const attempt = turn?.failedAttempts;
    const alone = host.alone();
    const callable =
      next !== undefined && !alone && !host.down(next.id) ? next : undefined;
    let meeting = this.#meeting;
    if (meeting === undefined) {
      meeting = { hands: [], chairTurn: turn };
      this.#meeting = meeting;
      host.event("meeting_start", chair.id);
    }
    host.log(
      `   ${chair.id} speaks${next === undefined ? "" : ` and gives the floor to ${next.id}`}`,
    );
    const spoke = await host.say(
      chair.id,
      "said",
      message,
      this.#toTable(chair.id),
      () => {
        if (callable === undefined) return;
        this.#floor = { seat: callable.id };
        host.addDue(callable.id, "floor");
        host.event("floor", callable.id, { given: true });
      },
    );
    if (alone) {
      return answer(
        [...(next === undefined ? [] : [couldNotAnswer(next)]), NO_HANDS].join(
          "\n\n",
        ),
        next !== undefined,
      );
    }
    const waitedFrom = Date.now();
    const ended = () => this.#meeting !== meeting;
    let last = spoke;
    const parts: HeardPart[] = [];
    if (next !== undefined && callable === undefined) {
      parts.push({ text: couldNotAnswer(next) });
    }
    if (callable !== undefined) {
      await host.until(() => ended() || this.#floor?.outcome !== undefined);
      const outcome = ended() ? undefined : this.#floor?.outcome;
      if (outcome !== undefined) this.#floor = undefined;
      if (outcome === "unused") {
        parts.push({ text: didNotSpeak(callable) });
      } else if (outcome === "down") {
        parts.push({ text: couldNotAnswer(callable) });
      } else if (outcome === "left") {
        parts.push({ text: noLongerWithFund(callable) });
      } else if (outcome !== undefined) {
        last = outcome;
        parts.push({
          text: `${callable.name}: ${outcome.line.body}`,
          position: outcome.line.position,
        });
      }
    }
    const quiet = [chair.id, next?.id];
    await host.until(
      () =>
        ended() ||
        host.roster.seats.every(
          (seat) =>
            quiet.includes(seat.id) ||
            host.down(seat.id) ||
            this.#reacted(seat.id, last.line.position),
        ),
    );
    if (turn !== undefined) turn.blockedMs += Date.now() - waitedFrom;
    if (ended()) return answer(MEETING_ENDED, true);

    const { shown, left } = fitParts(parts, MAX_SPOKEN_BYTES - 1_000);
    const hands = meeting.hands;
    // An answer to an attempt of the session that failed reaches no one.
    if (turn?.failedAttempts === attempt) {
      host.markShown(
        chair.id,
        turn,
        shown.flatMap((part) => part.position ?? []),
      );
      this.#handsShown.set(chair.id, hands.join(","));
    }
    return answer(
      [
        ...shown.map((part) => part.text),
        ...(left.length > 0 ? [notFittedNote(left, host.recordFile())] : []),
        hands.length > 0 ? handsLine(hands.map(host.nameOf)) : NO_HANDS,
      ].join("\n\n"),
      false,
      Number.POSITIVE_INFINITY,
    );
  }

  /**
   * True when the seat has had its moment to react to the speech at
   * `position`: it was shown it, and the turn that showed it has ended or
   * gone off to work; or it is busy in a turn that did not start with
   * speech alone, or that has gone off to work. A seat in a turn that only
   * hears speech and was not shown it is waited for into its next turn.
   */
  #reacted(seatId: string, position: number): boolean {
    const turn = this.#host.current(seatId);
    if (this.#host.sessionShown(seatId).positions.has(position)) {
      return (
        turn === undefined ||
        !turn.seen.positions.has(position) ||
        turn.sessionDone ||
        turn.calledWork
      );
    }
    return (
      turn !== undefined &&
      turn.collected &&
      (!turn.speechOnly || turn.calledWork)
    );
  }

  speak(seat: TeamSeat): SeatTool {
    return tool(
      "speak",
      "Speaks to the whole team at a meeting, once the portfolio manager has given you the floor. Everyone hears what you say at once, and the floor then returns to the portfolio manager. At a meeting, only what you say through this tool is heard; nothing else you write is shown to anyone.",
      { message: z.string().min(1) },
      async ({ message }) => {
        const floor = this.#floor;
        if (
          floor === undefined ||
          floor.seat !== seat.id ||
          floor.speaking === true ||
          floor.outcome !== undefined
        ) {
          this.#host.log(`   ${seat.id} tries to speak without the floor`);
          return answer(NOT_YOUR_FLOOR, true);
        }
        floor.speaking = true;
        this.#host.dropDue(seat.id, "floor");
        this.#host.log(`   ${seat.id} speaks`);
        try {
          floor.outcome = await this.#host.say(
            seat.id,
            "said",
            message,
            this.#toTable(seat.id),
            () => {
              this.#dropHand(seat.id);
            },
          );
        } catch (error) {
          floor.speaking = false;
          throw error;
        }
        this.#host.notify();
        return answer("Said.");
      },
    );
  }

  chairSpeak(chair: TeamSeat, others: readonly TeamSeat[]): SeatTool {
    return tool(
      "speak",
      `Addresses the whole team: this is how you hold a meeting. Everyone hears what you say at once, and a colleague who wants to speak raises a hand. To give a colleague the floor, put their id in next: only they can speak, and the floor returns to you when they have spoken. The result gives what they said and whose hands are up. A colleague who is in the middle of their own work when a meeting starts does not stop for it: they hear what is said between the steps of that work, or when it ends, and carry on. Given the floor while at work, they learn of it the same way, and the result comes once they have spoken or have finished that work without speaking. At a meeting, only what you say through this tool is heard; nothing else you write is shown to anyone. Your colleagues: ${others.map(colleagueLine).join("; ")}.`,
      {
        message: z.string().min(1),
        next: z.string().min(1).optional(),
      },
      async ({ message, next }) => {
        const roster = this.#host.roster;
        if (next === undefined)
          return this.#chairSpeaks(chair, message, undefined);
        const problem = addressProblem(roster, chair.id, [next]);
        if (problem !== undefined) return answer(problem, true);
        return this.#chairSpeaks(chair, message, roster.find(next));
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
        if (meeting === undefined) return answer(NO_MEETING, true);
        if (meeting.hands.includes(seat.id)) return answer("Your hand is up.");
        this.#host.log(`   ${seat.id} raises a hand`);
        await this.#host.say(seat.id, "hand", EMPTY_BODY.hand, {}, () => {
          const now = this.#meeting;
          if (now !== undefined && !now.hands.includes(seat.id)) {
            now.hands.push(seat.id);
          }
        });
        this.#markHandsShown(seat.id);
        return answer("Raised.");
      },
    );
  }

  lowerHand(seat: TeamSeat): SeatTool {
    return tool("lower_hand", "Lowers your hand.", {}, async () => {
      const meeting = this.#meeting;
      if (meeting === undefined) return answer(NO_MEETING, true);
      if (!meeting.hands.includes(seat.id)) {
        return answer("Your hand is not up.");
      }
      this.#host.log(`   ${seat.id} lowers a hand`);
      await this.#host.say(
        seat.id,
        "hand_down",
        EMPTY_BODY.hand_down,
        {},
        () => {
          this.#dropHand(seat.id);
        },
      );
      this.#markHandsShown(seat.id);
      return answer("Lowered.");
    });
  }
}
