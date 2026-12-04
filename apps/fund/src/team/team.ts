import { exchangeDate } from "#src/fund/market/exchange-date.ts";
import { AtWork } from "./at-work.ts";
import { DayRecord } from "./day-record.ts";
import { DownSeats, seatDownLine } from "./down-seats.ts";
import { called, hearing, newTurn, reports } from "./new-turn.ts";
import { OrderDues } from "./order-dues.ts";
import { Room } from "./room.ts";
import type { Roster, TeamSeat } from "./roster.ts";
import { SeatMarks } from "./seat-marks.ts";
import { allowedNames, BUILT_IN_TOOLS, seatTools } from "./seat-tools.ts";
import { ShownMarks } from "./shown-marks.ts";
import { Staffing } from "./staffing.ts";
import { systemPrompt } from "./system-prompt.ts";
import { Timeline } from "./timeline.ts";
import { TurnMessages, turnParts, turnPrompt } from "./turn-messages.ts";
import type { SeatTool, TeamOptions, Turn } from "./types.ts";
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
 * that is busy gets it when its turn ends, in a new one. The meeting itself
 * is the `Room`. When the chair is down, no turn starts.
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
  /** What is queued for the record and not on it yet. */
  readonly #queued = new Set<Pick<RecordLine, "seat" | "kind" | "toSeats">>();
  readonly #atWork: AtWork;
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
    this.#atWork = new AtWork({
      roster: options.roster,
      current: (seatId) => this.#current.get(seatId),
      down: this.#down,
      queued: () => this.#queued,
      wantsWork: (seatId) => this.#messages.wantsWork(seatId),
    });
    this.#room = new Room({
      roster: options.roster,
      log: options.log,
      say: (seatId, kind, body, to, onAdded) =>
        this.#say(seatId, kind, body, to, onAdded),
      current: (seatId) => this.#current.get(seatId),
      atWork: () => this.#atWork.colleagues(),
      unreadReports: () => this.#messages.unreadReports(this.#chair().id),
      unfinished: () => this.#unfinished(),
      chairWaits: () => this.#chairWaits(),
      alone: () => this.#solo !== undefined,
      down: (seatId) => this.#down.has(seatId),
      tellChair: (line) => {
        this.give(this.#chair().id, line);
      },
      addDue: (seatId, due) => {
        this.#messages.addDue(seatId, due);
      },
      event: (event, seat, fields) => {
        this.#timeline.event(event, seat, fields);
      },
    });
    this.#messages = new TurnMessages({
      record: this.#record,
      shown: this.#shown,
      room: this.#room,
      platform: options.platform,
      timeline: () => this.#timeline,
      nameOf: options.roster.nameOf,
      atWork: () => this.#atWork.colleagues(),
      waitingOrders: () => this.#orderDues.waiting,
    });
    this.#staffing = new Staffing({
      options,
      timeline: () => this.#timeline,
      messages: this.#messages,
      drop: (seat) => {
        this.#notes.delete(seat.id);
        this.#down.back(seat.id);
        this.#room.left(seat);
        this.#wakeAll();
      },
    });
    this.#orderDues = new OrderDues({
      roster: options.roster,
      messages: this.#messages,
      timeline: () => this.#timeline,
      poke: () => {
        this.#wakeAll();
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
   * Reads the session's record and what each seat was shown before, and
   * starts the session's timeline. Call it once, after the start.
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
    await this.#orderDues.open(platform, this.#shown);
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
    this.#wakeAll();
  }

  /** What the runner does for an analyst hired during the session. */
  onHire(hired: (seat: TeamSeat) => void): void {
    this.#staffing.onHire(hired);
  }

  /** A line of the day for the seat, which starts its next turn. */
  give(seatId: string, message: string): void {
    this.#messages.addLine(seatId, message);
    this.#wakeAll();
  }

  /**
   * Wakes the seats, then waits until the day is quiet (every seat idle,
   * nothing that starts a turn, no meeting on; when the chair is down: every
   * seat idle) and the marks are saved. On a failure of the program it throws.
   */
  async settle(): Promise<void> {
    this.#wakeAll();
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
        (!this.#room.meetingOn &&
          this.#options.roster.seats.every((seat) => !this.#wants(seat.id))))
    );
  }

  /** True when something waits that starts the seat's turn; for a seat that is down, only a message of the chair. */
  #wants(seatId: string): boolean {
    const called = this.#down.called(seatId);
    if (called !== undefined) return called;
    if (this.#messages.wants(seatId)) return true;
    return (
      seatId === this.#chair().id && (this.#room.untoldHand || this.#lull())
    );
  }

  /** True when something queued for the record will start the seat's turn. */
  #awaits(seatId: string): boolean {
    return (
      !this.#down.has(seatId) &&
      [...this.#queued].some((line) => hears(line, seatId))
    );
  }

  /** The chair's colleagues who are in a turn or have something waiting that starts one. */
  #unfinished(): string[] {
    return this.#options.roster.seats
      .filter(
        ({ id, role }) =>
          role !== "pm" &&
          (this.#busy.has(id) || this.#wants(id) || this.#awaits(id)),
      )
      .map(({ id }) => id);
  }

  #chairWaits(): boolean {
    const { id } = this.#chair();
    return this.#messages.wants(id) || this.#awaits(id);
  }

  /** A meeting is on, and nothing is left that would go on with it but the chair, for whom nothing else waits. */
  #lull(): boolean {
    return (
      this.#room.meetingOn &&
      !this.#room.floorHeld &&
      !this.#room.untoldHand &&
      this.#solo === undefined &&
      !this.#busy.has(this.#chair().id) &&
      !this.#chairWaits() &&
      this.#unfinished().length === 0
    );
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
    this.#room.cut();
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

  /** Starts a turn of every idle seat for which something waits. It runs after each change, because what waits for the chair at a meeting depends on all the others. */
  #wakeAll(): void {
    for (const seat of this.#options.roster.seats) this.#wake(seat.id);
    this.#waiters.notify();
  }

  #wake(seatId: string): void {
    if (this.#error !== undefined || this.#busy.has(seatId)) return;
    if (this.#chairDown()) return;
    if (this.#solo !== undefined && this.#solo !== seatId) return;
    if (!this.#wants(seatId)) return;
    const turn = newTurn(this.#nextTurn++, this.#seat(seatId));
    turn.lull = turn.seat.role === "pm" && this.#lull();
    this.#down.starting(seatId);
    this.#busy.add(seatId);
    this.#current.set(seatId, turn);
    this.#turnsStarted += 1;
    const run = this.#runTurn(turn);
    this.#running.add(run);
    void run.finally(() => this.#running.delete(run));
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
  ): Promise<void> {
    const queued = { seat: seatId, kind, toSeats };
    this.#queued.add(queued);
    await this.#record
      .add(seatId, kind, body, { toSeats, toEveryone }, (line) => {
        this.#timeline.event("entry", seatId, {
          position: line.position,
          kind,
          to: toEveryone ? "everyone" : [...toSeats],
        });
        onAdded?.(line);
        this.#down.delivered(line, this.#chair().id);
        this.#queued.delete(queued);
        this.#wakeAll();
      })
      .finally(() => this.#queued.delete(queued));
    await this.#options.records.meetingChanged();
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
      const composed = await this.#messages.compose(turn);
      const parts = turnParts(turn.note, composed);
      const prompt = turnPrompt(parts);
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
          parts,
          systemPrompt: this.promptOf(seat.id),
          tools,
          builtInTools: this.builtInTools(),
          allowedTools: allowedNames(tools, this.builtInTools()),
          onBuiltInTool: (name) => {
            this.#timeline.event("tool", seat.id, { name });
            called(turn, name);
          },
          hearing: () => hearing(turn),
          afterFailedAttempt: () => this.#toolCalls.ended(seat.id),
        });
      }
    } catch (error) {
      failure = error;
    }
    if (failure === undefined && wrote !== undefined) {
      try {
        await Promise.all([
          ...(seat.role === "pm" && this.#error === undefined
            ? [this.#room.chairDone(turn)]
            : []),
          this.#close(turn, wrote),
        ]);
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
      operations.turn(seat.id, heard, Date.now() - turn.started);
    } else {
      this.#turnsStarted -= 1;
    }
    if (ran && !hearing(turn)) await files.afterTurn(seat.id);
    if (!ran && failure === undefined && !turn.collected) this.#giveBack(turn);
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
    this.#wakeAll();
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
   * heard speech, its report to the chair (`reports`), else its note.
   * Whether a meeting is on is read as the entry is queued, so it agrees
   * with the order of the record. It is never speech: a seat that held the
   * floor in this turn and said nothing with `speak` did not speak.
   */
  async #close(turn: Turn, wrote: string): Promise<void> {
    this.#closing.set(turn.seat.id, wrote);
    this.#room.floorUnused(turn);
    turn.closed = hearing(turn);
    if (turn.closed) return;
    const report = reports(turn, this.#room.meetingOn);
    await this.#say(
      turn.seat.id,
      report ? "report" : "note",
      wrote,
      { toSeats: report ? [this.#chair().id] : [] },
      () => {
        turn.closed = true;
      },
    );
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
    turn.closed = true;
    this.#down.went(seat.id, error.reason);
    this.#timeline.event("seat_down", seat.id, { turn: turn.id });
    this.#options.log(`   ${seat.id} is down: ${error.message}`);
    if (seat.role === "pm") this.#room.cut();
    else {
      this.#room.seatDown(seat);
      const line = seatDownLine(seat, error.reason, error.attempts);
      this.give(this.#chair().id, line);
    }
  }

  #giveBack(turn: Turn): void {
    this.#messages.giveBack(turn);
    if (turn.note !== undefined) this.#notes.set(turn.seat.id, turn.note);
    turn.note = undefined;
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
        calls: this.#toolCalls,
        called: (name) => {
          this.#timeline.event("tool", seat.id, { name });
          const turn = this.#current.get(seat.id);
          if (turn !== undefined) called(turn, name);
        },
        fail: (error) => {
          this.#fail(error);
        },
      }),
    );
  }
}
