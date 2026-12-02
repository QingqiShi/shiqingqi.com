import type { DayRecord } from "./day-record.ts";
import type { PlatformClient } from "./platform-client.ts";
import { FLOOR_LINE, MEETING_ENDED, type Room } from "./room.ts";
import { emptySeen } from "./seat-marks.ts";
import type { ShownMarks } from "./shown-marks.ts";
import { signOffRequestFor, signOffResultFor } from "./sign-off-request.ts";
import type { Timeline } from "./timeline.ts";
import type { Due, Seen, Turn } from "./types.ts";
import {
  fitParts,
  heardBlock,
  heardPart,
  hears,
  isAddressed,
  MAX_SPOKEN_BYTES,
  unheard,
  type RecordLine,
} from "./unheard.ts";

export const MEANWHILE = "Meanwhile:";

/** What a seat is shown, in order: the end of a meeting, what it heard, then the program's lines. */
export interface TurnMessage {
  lead: string[];
  heard: string[];
  lines: string[];
}

/** The message of a turn: the seat's note for its first turn of the run around what it is shown. */
export function turnPrompt(
  note: string | undefined,
  { lead, heard, lines }: TurnMessage,
): string {
  return [note, ...lead, ...heard, ...lines]
    .filter((part) => part !== undefined)
    .join("\n\n");
}

/** A message composed for a turn, which counts as shown only once `take` runs. */
export interface Composed extends TurnMessage {
  /** The seat gets the message in `turn`: all of it now counts as shown and given. */
  take: () => void;
}

interface TurnMessagesDeps {
  record: DayRecord;
  shown: ShownMarks;
  room: Room;
  platform: PlatformClient;
  timeline: () => Timeline;
  nameOf: (seatId: string) => string;
  /** The analysts in a turn of their own work now. */
  analystsAtWork: () => string[];
}

/** An analyst at work, and whether a message or a report of theirs is among those just shown. */
export interface AtWork {
  name: string;
  sent: boolean;
  /** Their report is above, and they are at work again in a new turn. */
  reported?: boolean;
}

export function atWorkName({ name, sent, reported }: AtWork): string {
  if (reported === true)
    return `${name} (at work again since the report above)`;
  return sent ? `${name} (sent a message above)` : name;
}

/** The line the portfolio manager gets with its messages: who is at work, the senders of those messages included. */
export function atWorkLine(atWork: readonly AtWork[]): string {
  return atWork.length > 0
    ? `Analysts at work: ${atWork.map(atWorkName).join(", ")}`
    : "No analyst is at work.";
}

/**
 * What waits for each seat and what it is shown: the entries of the record
 * it may hear and was not shown, what the program has for it (`Due`), and
 * the lines of the day (the opening, the turn to wrap up).
 */
export class TurnMessages {
  readonly #deps: TurnMessagesDeps;
  readonly #due = new Map<string, Set<Due>>();
  /** How often each due of each seat was added, so that one added while a message is composed is kept. */
  readonly #added = new Map<string, number>();
  readonly #dayLines = new Map<string, string[]>();
  /** Changes to the team, which come with the seat's next thing and start no turn. */
  readonly #news = new Map<string, string[]>();

  constructor(deps: TurnMessagesDeps) {
    this.#deps = deps;
  }

  due(seatId: string): ReadonlySet<Due> {
    return this.#dueOf(seatId);
  }

  addDue(seatId: string, due: Due): void {
    this.#dueOf(seatId).add(due);
    const key = `${seatId}\0${due}`;
    this.#added.set(key, (this.#added.get(key) ?? 0) + 1);
  }

  dropDue(seatId: string, due: Due): void {
    this.#dueOf(seatId).delete(due);
  }

  addLine(seatId: string, message: string): void {
    const lines = this.#dayLines.get(seatId) ?? [];
    lines.push(message);
    this.#dayLines.set(seatId, lines);
  }

  /** A change to the team that the seat is shown with its next thing; alone it starts no turn. */
  addNews(seatId: string, line: string): void {
    this.#news.set(seatId, [...(this.#news.get(seatId) ?? []), line]);
  }

  /** The seat was let go: nothing waits for it any more. */
  forget(seatId: string): void {
    this.#due.delete(seatId);
    this.#dayLines.delete(seatId);
    this.#news.delete(seatId);
  }

  /** True when something waits for the seat that starts a turn. */
  wants(seatId: string): boolean {
    if ([...this.due(seatId)].some((due) => due !== "meetingEnded")) {
      return true;
    }
    if ((this.#dayLines.get(seatId)?.length ?? 0) > 0) return true;
    const shown = this.#deps.shown.day(seatId).positions;
    return this.#deps.record.lines.some(
      (line) => !shown.has(line.position) && hears(line, seatId),
    );
  }

  /** Marks entries as shown to the seat in `turn`. */
  markShown(seatId: string, turn: Turn | undefined, positions: number[]): void {
    if (positions.length === 0) return;
    const seen = emptySeen();
    for (const position of positions) seen.positions.add(position);
    this.#see(seatId, turn, seen);
  }

  /** A turn that failed gives back what it was shown and given, for a later turn. */
  giveBack(turn: Turn): void {
    const seatId = turn.seat.id;
    this.#deps.shown.takeBack(seatId, turn.seen);
    turn.seen = emptySeen();
    for (const due of turn.taken.dues) this.#dueOf(seatId).add(due);
    if (turn.taken.lines.length > 0) {
      this.#dayLines.set(seatId, [
        ...turn.taken.lines,
        ...(this.#dayLines.get(seatId) ?? []),
      ]);
    }
    if (turn.taken.news.length > 0) {
      this.#news.set(seatId, [
        ...turn.taken.news,
        ...(this.#news.get(seatId) ?? []),
      ]);
    }
    turn.taken = { dues: [], lines: [], news: [] };
    this.#deps.room.forgetHands(seatId);
  }

  #dueOf(seatId: string): Set<Due> {
    const due = this.#due.get(seatId) ?? new Set<Due>();
    this.#due.set(seatId, due);
    return due;
  }

  #see(seatId: string, turn: Turn | undefined, seen: Seen): void {
    const before = this.#deps.shown.session(seatId);
    if (turn !== undefined) {
      for (const position of seen.positions) {
        if (!before.positions.has(position)) turn.seen.positions.add(position);
      }
      for (const order of seen.orders) {
        if (!before.orders.has(order)) turn.seen.orders.add(order);
      }
      for (const order of seen.decisions) {
        if (!before.decisions.has(order)) turn.seen.decisions.add(order);
      }
    }
    this.#deps.shown.mark(seatId, seen);
    if (seen.positions.size > 0) {
      this.#deps.timeline().event("shown", seatId, {
        positions: [...seen.positions],
      });
    }
  }

  /**
   * What the seat has not been shown: `lead` (the end of a meeting),
   * `heard` (messages, then speech with the hands up), and `lines` (the
   * changes to the team, the floor, the sign-off request or result, and at
   * the opening of a turn the lines of the day). Nothing of it counts as shown until `take`. With
   * `budget`, entries come whole and oldest first up to that many bytes;
   * the rest comes later.
   */
  async compose(
    turn: Turn,
    opening: boolean,
    budget?: number,
  ): Promise<Composed> {
    const { shown, room, platform, nameOf } = this.#deps;
    const seatId = turn.seat.id;
    const due = this.#dueOf(seatId);
    const added = new Map(
      [...due].map((item) => [item, this.#added.get(`${seatId}\0${item}`)]),
    );
    const has = (item: Due) => added.has(item);
    const session = shown.session(seatId);
    // What the seat was shown in the session, also by an agent session
    // before an interruption, is never shown again as new: the seat's first
    // note of the run gives it as what came before.
    let entries = unheard(
      this.#deps.record.lines,
      shown.day(seatId).positions,
      seatId,
    );
    if (budget !== undefined) {
      const fitted = new Set(
        fitParts(
          entries.map((line) => heardPart(line, seatId, nameOf)),
          budget,
        ).shown.flatMap((part) => part.position ?? []),
      );
      entries = entries.filter((line) => fitted.has(line.position));
    }
    const request = has("signOff")
      ? await signOffRequestFor(platform, seatId, session.orders)
      : undefined;
    const result = has("signOffResult")
      ? await signOffResultFor(platform, seatId, shown.day(seatId).decisions)
      : undefined;
    const consumed = (item: Due) =>
      due.has(item) &&
      added.get(item) === this.#added.get(`${seatId}\0${item}`);
    // A sign-off request with no order left to show has nothing to give.
    if (has("signOff") && request === undefined && consumed("signOff")) {
      due.delete("signOff");
    }
    // Likewise a result with no decision left that the seat was not shown.
    if (
      has("signOffResult") &&
      result === undefined &&
      consumed("signOffResult")
    ) {
      due.delete("signOffResult");
    }

    const messages = entries.filter(isAddressed);
    const speech = entries.filter((line) => !isAddressed(line));
    const text = (line: RecordLine) => heardPart(line, seatId, nameOf).text;
    const hands = room.handsFor(seatId, speech.length > 0);
    const from = (kind: string) =>
      new Set(
        messages.filter((line) => line.kind === kind).map((line) => line.seat),
      );
    const senders = from("message");
    const reporters = from("report");
    const heard = heardBlock({
      messages: messages.map(text),
      atWork:
        turn.seat.role === "pm"
          ? atWorkLine(
              this.#deps.analystsAtWork().map((id) => ({
                name: nameOf(id),
                sent: senders.has(id),
                reported: reporters.has(id),
              })),
            )
          : undefined,
      speech: speech.map(text),
      hands: hands?.line,
    });
    const floor = has("floor");
    const start = opening && has("start");
    const given = opening ? [...(this.#dayLines.get(seatId) ?? [])] : [];
    const news = [...(this.#news.get(seatId) ?? [])];
    const lines = [
      ...news,
      ...(floor ? [FLOOR_LINE] : []),
      ...(request === undefined ? [] : [request.text]),
      ...(result === undefined ? [] : [result.text]),
      ...given,
    ];
    const lead = has("meetingEnded") ? [MEETING_ENDED] : [];

    const take = () => {
      const gave: Due[] = [];
      if (lead.length > 0) gave.push("meetingEnded");
      if (floor) gave.push("floor");
      if (request !== undefined) gave.push("signOff");
      if (result !== undefined) gave.push("signOffResult");
      if (start) gave.push("start");
      for (const item of gave) {
        if (!consumed(item)) continue;
        due.delete(item);
        turn.taken.dues.push(item);
      }
      if (given.length > 0) {
        this.#dayLines.get(seatId)?.splice(0, given.length);
        turn.taken.lines.push(...given);
      }
      if (news.length > 0) {
        this.#news.get(seatId)?.splice(0, news.length);
        turn.taken.news.push(...news);
      }
      this.#see(seatId, turn, {
        positions: new Set(entries.map((line) => line.position)),
        orders: new Set(request?.ids),
        decisions: new Set(result?.decided),
      });
      if (hands !== undefined) room.handsSeen(seatId, hands.key);
      if (floor) {
        room.floorShown(seatId, turn);
        this.#deps.timeline().event("floor", seatId, { shown: true });
      }
      if (messages.length > 0) turn.addressed = true;
      if (!opening) return;
      turn.collected = true;
      turn.start = start;
      turn.byMeeting =
        (speech.length > 0 || floor) &&
        messages.length === 0 &&
        request === undefined &&
        result === undefined &&
        !start &&
        given.length === 0;
      turn.speechOnly = turn.byMeeting && !floor;
    };
    return { lead, heard, lines, take };
  }

  /** A tool answer of the turn, with what the seat was not shown yet under `Meanwhile:`. */
  async meanwhile<T extends { content: unknown[] }>(
    turn: Turn,
    result: T,
  ): Promise<T> {
    const size = Buffer.byteLength(JSON.stringify(result.content));
    const { lead, heard, lines, take } = await this.compose(
      turn,
      false,
      Math.max(MAX_SPOKEN_BYTES - size, 1_000),
    );
    take();
    const parts = [...lead, ...heard, ...lines];
    if (parts.length === 0) return result;
    return {
      ...result,
      content: [
        ...result.content,
        { type: "text", text: `\n\n${[MEANWHILE, ...parts].join("\n\n")}` },
      ],
    };
  }
}
