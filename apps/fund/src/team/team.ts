import { exchangeDate } from "#src/fund/market/exchange-date.ts";
import { DayRecord } from "./day-record.ts";
import { DownSeats, seatDownLine } from "./down-seats.ts";
import { atWork, hearing, newTurn, reports } from "./new-turn.ts";
import { OrderDues } from "./order-dues.ts";
import { Room } from "./room.ts";
import type { Roster, TeamSeat } from "./roster.ts";
import { SeatMarks } from "./seat-marks.ts";
import { allowedNames, BUILT_IN_TOOLS, seatTools } from "./seat-tools.ts";
import { ShownMarks } from "./shown-marks.ts";
import { duesOnResume } from "./sign-off-request.ts";
import { Staffing } from "./staffing.ts";
import { systemPrompt } from "./system-prompt.ts";
import { Timeline } from "./timeline.ts";
import { TurnMessages, turnPrompt } from "./turn-messages.ts";
import type { Said, SeatTool, TeamOptions, Turn } from "./types.ts";
import { hears, type RecordLine, type SpokenKind } from "./unheard.ts";
import { Waiters } from "./waiters.ts";
import { SeatDownError } from "./with-retries.ts";
import { RunningToolCalls, wrapTool } from "./wrap-tool.ts";

export type {
  SeatSessions,
  SeatTool,
  SessionCall,
  TeamOptions,
} from "./types.ts";

export { BUILT_IN_TOOLS, SERVER } from "./seat-tools.ts";

/**
 * The seats of one run, each with one session and never two turns at
 * once; different seats work at the same time. A seat that is idle starts
 * a turn as soon as something it may hear arrives (a message or a report to
 * it, speech at a meeting), or the program has something for it (the start of the
 * day, the floor, a sign-off request or result, a line of the day); a seat
 * that is busy is shown it under `Meanwhile:` in the answer of its next
 * call of a tool of the program, or in a new turn when it calls none. The
 * meeting itself is the `Room`. When the chair is down, no turn starts.
 */
export class Team {
  readonly #options: TeamOptions;
  readonly #notes = new Map<string, string>();
  readonly #record: DayRecord;
  #opened = false;
  #key: string | undefined;
  readonly #shown = new ShownMarks();
  #timeline = new Timeline(undefined);
  readonly #busy = new Set<string>();
  readonly #current = new Map<string, Turn>();
  readonly #running = new Set<Promise<void>>();
  readonly #waiters = new Waiters();
  readonly #room: Room;
  readonly #messages: TurnMessages;
  readonly #beforeTurn = new Map<string, () => Promise<void>>();
  readonly #closing = new Map<string, string>();
  readonly #down = new DownSeats();
  readonly #toolCalls = new RunningToolCalls();
  #turnsStarted = 0;
  #hearingTurns = 0;
  #nextTurn = 1;
  #persisting: Promise<void> = Promise.resolve();
  /** In a one-seat run, the only seat that may start a turn; false once it had it. */
  #solo: string | false | undefined;
  readonly #staffing: Staffing;
  readonly #orderDues: OrderDues;

  constructor(options: TeamOptions) {
    this.#options = options;
    this.#record = new DayRecord(options.platform);
    this.#room = new Room({
      roster: options.roster,
      log: options.log,
      say: (seatId, kind, body, to, onAdded) =>
        this.#say(seatId, kind, body, to, onAdded),
      until: (check) => this.#waiters.until(check),
      notify: () => {
        this.#waiters.notify();
      },
      current: (seatId) => this.#current.get(seatId),
      sessionShown: (seatId) => this.#shown.session(seatId),
      alone: () => this.#solo !== undefined,
      down: (seatId) => this.#down.has(seatId),
      markShown: (seatId, turn, positions) => {
        this.#messages.markShown(seatId, turn, positions);
      },
      addDue: (seatId, due) => {
        this.#messages.addDue(seatId, due);
      },
      dropDue: (seatId, due) => {
        this.#messages.dropDue(seatId, due);
      },
      event: (event, seat, fields) => {
        this.#timeline.event(event, seat, fields);
      },
      nameOf: options.roster.nameOf,
      recordFile: () =>
        `${options.folders.records}/meetings/${this.#sessionKey()}.md`,
    });
    this.#messages = new TurnMessages({
      record: this.#record,
      shown: this.#shown,
      room: this.#room,
      platform: options.platform,
      timeline: () => this.#timeline,
      nameOf: options.roster.nameOf,
      analystsAtWork: () =>
        options.roster.seats
          .filter((seat) => seat.role === "analyst")
          .filter((seat) => atWork(this.#current.get(seat.id)))
          .map((seat) => seat.id),
    });
    this.#staffing = new Staffing({
      options,
      timeline: () => this.#timeline,
      messages: this.#messages,
      drop: (seatId) => {
        this.#notes.delete(seatId);
        this.#down.back(seatId);
        this.#room.left(seatId);
        this.#waiters.notify();
      },
    });
    this.#orderDues = new OrderDues({
      roster: options.roster,
      messages: this.#messages,
      timeline: () => this.#timeline,
      poke: (seatId) => {
        this.#poke(seatId);
      },
    });
  }

  get roster(): Roster {
    return this.#options.roster;
  }

  /** The turns in this run that only heard speech. */
  get hearingTurns(): number {
    return this.#hearingTurns;
  }

  /** The turns started in this run. */
  get turnsStarted(): number {
    return this.#turnsStarted;
  }

  /** Today's record, as this run knows it. */
  record(): readonly RecordLine[] {
    return this.#record.lines;
  }

  /** The seats that are down now, with why their last attempt failed. */
  readonly unsolved = () => this.#down.unsolved();

  /**
   * Reads the session's record, what each seat was shown before, and starts
   * the session's timeline. When the session carries on, an order proposed
   * in it that waits for the risk officer and that it was not shown is due
   * to it, and a decision the chair was not shown is due to the chair. Call
   * it once, after the start.
   */
  async open(): Promise<void> {
    if (this.#opened) return;
    this.#opened = true;
    const { platform, folders } = this.#options;
    const meetingId = platform.meetingId;
    if (meetingId === undefined) return;
    const key = await this.#record.read(this.#chair().id);
    this.#key = key;
    this.#shown.load(new SeatMarks(folders, key, meetingId));
    this.#timeline = Timeline.open(this.#options, key, meetingId);
    this.#timeline.event("day_open", undefined, {
      meeting: meetingId,
      resumed: this.#shown.resumed,
    });
    const chair = this.#chair().id;
    const risk = this.#options.roster.risk().id;
    const due = await duesOnResume(
      platform,
      chair,
      this.#shown.day(risk).orders,
      this.#shown.day(chair).decisions,
    );
    if (due.signOff) this.#messages.addDue(risk, "signOff");
    if (due.signOffResult) this.#messages.addDue(chair, "signOffResult");
  }

  /** Marks the end of the day in the timeline, and waits until what each seat was shown is saved and the site has the timeline, or cannot be given it. */
  async closed(ended: "closed" | "interrupted"): Promise<void> {
    this.#timeline.event("day_close", undefined, { ended });
    await Promise.all([this.#persist(), this.#timeline.close()]);
  }

  /**
   * True when the seat has started its day: its first turn of the day ended
   * well, or a turn that was cut off already did work (an entry of its
   * own), which a new session would not know of and might do again.
   */
  started(seatId: string): boolean {
    return (
      this.#shown.started(seatId) ||
      this.#record.lines.some(
        (line) =>
          line.seat === seatId &&
          line.kind !== "hand" &&
          line.kind !== "hand_down",
      )
    );
  }

  /** Text that comes first in the seat's first turn of the run. */
  noteFor(seatId: string, first: string): void {
    this.#notes.set(seatId, first);
  }

  /** The record positions the seat was shown in the session, in this run or an earlier one. */
  shownBefore(seatId: string): ReadonlySet<number> {
    return this.#shown.day(seatId).positions;
  }

  /** Runs `hook` before each turn of the seat starts. */
  beforeTurn(seatId: string, hook: () => Promise<void>): void {
    this.#beforeTurn.set(seatId, hook);
  }

  /** The start of the seat's day, with `message` as the line of its first turn. */
  begin(seatId: string, message?: string): void {
    if (message !== undefined) this.#messages.addLine(seatId, message);
    this.#messages.addDue(seatId, "start");
    this.#poke(seatId);
  }

  /** What the runner does for an analyst hired during the session. */
  onHire(hired: (seat: TeamSeat) => void): void {
    this.#staffing.onHire(hired);
  }

  /** A line of the day for the seat, which starts its next turn. */
  give(seatId: string, message: string): void {
    this.#messages.addLine(seatId, message);
    this.#poke(seatId);
  }

  /**
   * Starts a turn for every idle seat that something waits for, as on a
   * resume, then waits until the day is quiet and the marks are saved:
   * every seat idle, nothing that starts a turn not shown (when the chair
   * is down: every seat idle). On a failure of the program, it stops every
   * session, waits for the turns to end, and throws.
   */
  async settle(): Promise<void> {
    for (const seat of this.#options.roster.seats) this.#wake(seat.id);
    await this.#waitOrDrain(() => this.#quiet());
  }

  /** One turn of one seat with `prompt`, and no other turn; gives what it wrote. */
  async soloTurn(seatId: string, prompt: string): Promise<string> {
    this.#solo = seatId;
    this.give(seatId, prompt);
    await this.#waitOrDrain(() => this.#busy.size === 0);
    return this.#closing.get(seatId) ?? "";
  }

  /** Stops every session and waits for the turns to end. */
  async stop(error: Error): Promise<void> {
    this.#fail(error);
    await this.#drain();
  }

  get #error(): Error | undefined {
    return this.#waiters.error;
  }

  async #waitOrDrain(check: () => boolean): Promise<void> {
    await this.#waiters.until(check).catch(async (error: unknown) => {
      await this.#drain();
      throw error;
    });
    await this.#persisting;
  }

  #quiet(): boolean {
    return (
      this.#busy.size === 0 &&
      (this.#chairDown() ||
        this.#options.roster.seats.every((seat) => !this.#wants(seat.id)))
    );
  }

  /** True when something waits that starts the seat's turn; for a seat that is down, only a message of the chair. */
  #wants(seatId: string): boolean {
    return this.#down.called(seatId) ?? this.#messages.wants(seatId);
  }

  #chairDown(): boolean {
    return this.#down.has(this.#chair().id);
  }

  async #drain(): Promise<void> {
    while (this.#running.size > 0) await Promise.allSettled([...this.#running]);
    await this.#persisting;
  }

  #fail(error: unknown): void {
    const first = this.#waiters.fail(error);
    if (first === undefined) return;
    this.#options.platform.stopWaiting();
    this.#options.sessions.stop(first);
  }

  #seat(id: string): TeamSeat {
    const seat = this.#options.roster.find(id);
    if (!seat) throw new Error(`There is no seat ${id}.`);
    return seat;
  }

  #chair(): TeamSeat {
    return this.#options.roster.chair();
  }

  #sessionKey(): string {
    return this.#key ?? exchangeDate(new Date(), "America/New_York");
  }

  /** Something new waits for the seat: it starts a turn if it is idle. */
  #poke(seatId: string): void {
    this.#wake(seatId);
    this.#waiters.notify();
  }

  /** Starts a turn of the seat when it is idle and something waits for it; gives the turn. */
  #wake(seatId: string): Turn | undefined {
    if (this.#error !== undefined || this.#busy.has(seatId)) return undefined;
    if (!this.#options.roster.has(seatId)) return undefined;
    if (this.#chairDown()) return undefined;
    if (this.#solo !== undefined && this.#solo !== seatId) return undefined;
    if (!this.#wants(seatId)) return undefined;
    this.#down.starting(seatId);
    const turn = newTurn(this.#nextTurn++, this.#seat(seatId));
    this.#busy.add(seatId);
    this.#current.set(seatId, turn);
    this.#turnsStarted += 1;
    const run = this.#runTurn(turn);
    this.#running.add(run);
    void run.finally(() => this.#running.delete(run));
    return turn;
  }

  /** Delivers an entry: every seat that may hear it and is idle starts a turn. */
  #deliver(line: RecordLine): void {
    this.#down.delivered(line, this.#chair().id);
    for (const seat of this.#options.roster.seats) {
      if (hears(line, seat.id)) this.#wake(seat.id);
    }
    this.#waiters.notify();
  }

  /** Records what a seat said or wrote and delivers it; `onAdded` runs before it is delivered. */
  async #say(
    seatId: string,
    kind: SpokenKind,
    body: string,
    {
      toSeats = [],
      toEveryone = false,
    }: { toSeats?: readonly string[]; toEveryone?: boolean } = {},
    onAdded?: (line: RecordLine) => void,
  ): Promise<Said> {
    const said = await this.#record.add(
      seatId,
      kind,
      body,
      { toSeats, toEveryone },
      (line) => {
        this.#timeline.event("entry", seatId, {
          position: line.position,
          kind,
          to: toEveryone ? "everyone" : [...toSeats],
        });
        onAdded?.(line);
        this.#deliver(line);
        return { line };
      },
    );
    await this.#options.records.meetingChanged();
    return said;
  }

  /** A turn: from the moment the program decided on it to the end of the seat's work. */
  async #runTurn(turn: Turn): Promise<void> {
    const { seat } = turn;
    const { sessions, operations, files, log } = this.#options;
    let failure: unknown;
    let ran = false;
    let wrote: string | undefined;
    try {
      await this.#beforeTurn.get(seat.id)?.();
      turn.note = this.#notes.get(seat.id);
      this.#notes.delete(seat.id);
      const composed = await this.#messages.compose(turn, true);
      const prompt = turnPrompt(turn.note, composed);
      // Nothing counts as shown or given until the session starts.
      if (this.#error === undefined) composed.take();
      if (prompt !== "" && this.#error === undefined) {
        ran = true;
        turn.started = Date.now();
        this.#timeline.event("turn_start", seat.id, { turn: turn.id });
        log(`== ${seat.id} starts a turn`);
        const tools = this.#tools(seat);
        wrote = await sessions.run({
          seat,
          prompt,
          systemPrompt: this.promptOf(seat.id),
          tools,
          builtInTools: this.builtInTools(),
          allowedTools: allowedNames(tools, this.builtInTools()),
          onBuiltInTool: (name) => {
            this.#timeline.event("tool", seat.id, { name });
            this.#calledWork(turn);
            turn.worked = true;
          },
          hearing: () => hearing(turn),
          afterFailedAttempt: async () => {
            turn.failedAttempts += 1;
            await this.#toolCalls.ended(seat.id);
          },
        });
      }
    } catch (error) {
      failure = error;
    }
    turn.sessionDone = true;
    this.#waiters.notify();
    if (failure === undefined && wrote !== undefined) {
      try {
        await this.#close(turn, wrote);
      } catch (error) {
        failure = error;
      }
    }
    if (failure instanceof SeatDownError) {
      this.#seatDown(turn, failure);
    } else if (failure !== undefined) {
      this.#giveBack(turn);
      this.#fail(failure);
    }
    if (ran && failure === undefined) this.#down.back(seat.id);
    if (ran) {
      const heard = failure === undefined && hearing(turn);
      if (heard) this.#hearingTurns += 1;
      operations.turn(
        seat.id,
        heard,
        Date.now() - turn.started - turn.blockedMs,
      );
    } else {
      this.#turnsStarted -= 1;
    }
    if (this.#room.heldIn(turn)) {
      this.#room.end(failure !== undefined || this.#error !== undefined);
    }
    if (ran && !hearing(turn)) await files.afterTurn(seat.id);
    if (!ran && failure === undefined && !turn.collected) {
      this.#giveBack(turn);
    }
    if (ran && failure === undefined && turn.start) this.#shown.start(seat.id);
    if (this.#solo === seat.id) this.#solo = false;
    this.#busy.delete(seat.id);
    this.#current.delete(seat.id);
    if (ran) {
      this.#timeline.event("turn_end", seat.id, {
        turn: turn.id,
        ...(failure === undefined ? {} : { failed: true }),
      });
    }
    void this.#persist();
    this.#waiters.notify();
    this.#wake(seat.id);
  }

  /** Writes what each seat was shown, less what the turns still running were shown. */
  #persist(): Promise<void> {
    this.#persisting = this.#shown
      .save((seatId) => this.#current.get(seatId)?.seen)
      .catch((error: unknown) => {
        this.#options.log(
          `   (what the seats were shown could not be saved: ${error instanceof Error ? error.message : String(error)})`,
        );
      });
    return this.#persisting;
  }

  /**
   * What the seat wrote at the end of a turn: nothing when the turn only
   * heard speech, an analyst's report to the chair (`reports`), else its
   * note. It is never speech: a seat that held the floor in this turn and
   * said nothing with `speak` did not speak.
   */
  async #close(turn: Turn, wrote: string): Promise<void> {
    this.#closing.set(turn.seat.id, wrote);
    this.#room.floorUnused(turn);
    if (hearing(turn)) return;
    const report = reports(turn, wrote);
    await this.#say(turn.seat.id, report ? "report" : "note", wrote, {
      toSeats: report ? [this.#chair().id] : [],
    });
  }

  /**
   * Every attempt of the turn failed: what it was shown and given waits
   * again, and the seat is down. The chair is told of a colleague; when
   * the chair is down, no turn starts any more and the run interrupts the
   * day once the turns at work have ended (`finishDay`).
   */
  #seatDown(turn: Turn, error: SeatDownError): void {
    const { seat } = turn;
    this.#giveBack(turn);
    this.#down.went(seat.id, error.reason);
    this.#room.seatDown(seat.id);
    this.#timeline.event("seat_down", seat.id, { turn: turn.id });
    this.#options.log(`   ${seat.id} is down: ${error.message}`);
    const chair = this.#chair();
    if (seat.id === chair.id) {
      this.#waiters.notify();
      return;
    }
    this.give(chair.id, seatDownLine(seat, error.reason, error.attempts));
  }

  #giveBack(turn: Turn): void {
    this.#messages.giveBack(turn);
    if (turn.note !== undefined) this.#notes.set(turn.seat.id, turn.note);
    turn.note = undefined;
  }

  /** The turn has gone off to work: the room's moment to react is over for it. */
  #calledWork(turn: Turn | undefined): void {
    if (turn === undefined || turn.calledWork) return;
    turn.calledWork = true;
    this.#waiters.notify();
  }

  /** The tools a seat gets, the same in every turn. */
  toolsOf(seatId: string): SeatTool[] {
    return this.#tools(this.#seat(seatId));
  }

  /** The system prompt of a seat. */
  promptOf(seatId: string): string {
    return systemPrompt(this.#seat(seatId), this.#options.language);
  }

  /** The agent process's own tools that a session shows. */
  builtInTools(): readonly string[] {
    return this.#options.web !== undefined ? [] : BUILT_IN_TOOLS;
  }

  /** The names a seat's session may call. */
  allowedTools(seat: TeamSeat): string[] {
    return allowedNames(this.#tools(seat), this.builtInTools());
  }

  #tools(seat: TeamSeat): SeatTool[] {
    return seatTools(seat, {
      options: this.#options,
      room: this.#room,
      sessionKey: this.#sessionKey(),
      send: async (seatId, message, toSeats) => {
        await this.#say(seatId, "message", message, { toSeats });
      },
      afterCall: (name, input, body) => {
        this.#orderDues.after(seat, name, input, body);
      },
      hire: (input) => this.#staffing.hire(seat, input),
      dismiss: (input) => this.#staffing.dismiss(seat, input),
    }).map((given) =>
      wrapTool(seat.id, given, {
        error: () => this.#error,
        current: () => this.#current.get(seat.id),
        calls: this.#toolCalls,
        called: (name) => {
          this.#timeline.event("tool", seat.id, { name });
        },
        calledWork: (turn) => {
          this.#calledWork(turn);
        },
        worked: (turn) => {
          if (turn !== undefined) turn.worked = true;
        },
        meanwhile: (turn, result) => this.#messages.meanwhile(turn, result),
        fail: (error) => {
          this.#fail(error);
        },
      }),
    );
  }
}
