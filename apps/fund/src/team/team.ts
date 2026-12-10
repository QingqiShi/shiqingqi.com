import { exchangeDate } from "#src/fund/market/exchange-date.ts";
import { allowedNames, BUILT_IN_TOOLS, agentTools } from "./agent-tools.ts";
import { Busy } from "./busy.ts";
import { Deliveries } from "./deliveries.ts";
import { DeliveryFile } from "./delivery-file.ts";
import { LocalMessageLog } from "./local-message-log.ts";
import { MeetingState } from "./meeting-state.ts";
import { called, hearing, newTurn, reports } from "./new-turn.ts";
import { OrderPendingNotices } from "./order-pending-notices.ts";
import type { Roster, TeamAgent } from "./roster.ts";
import { RunnerEvents } from "./runner-events.ts";
import { Staffing } from "./staffing.ts";
import { systemPrompt } from "./system-prompt.ts";
import { TurnMessages, turnParts, turnPrompt } from "./turn-messages.ts";
import type { AgentTool, TeamOptions, Turn } from "./types.ts";
import {
  UnavailableAgents,
  agentUnavailableLine,
} from "./unavailable-agents.ts";
import {
  hears,
  type MessageLogLine,
  type QueuedLine,
  type SpokenKind,
} from "./undelivered.ts";
import { Waiters } from "./waiters.ts";
import { AgentUnavailableError } from "./with-retries.ts";
import { RunningToolCalls, wrapTool } from "./wrap-tool.ts";

export type {
  AgentSessions,
  AgentTool,
  AgentSessionCall,
  TeamOptions,
} from "./types.ts";

export { BUILT_IN_TOOLS, SERVER } from "./agent-tools.ts";

/**
 * The agents of one runner process, each with one agent session and never
 * two turns at once; different agents work at the same time. An agent that
 * is idle starts a turn as soon as something it may hear arrives (a private
 * message or a report to it, speech at a meeting), or the program has
 * something for it (the start of the day, the PM's call on it, a sign-off
 * request or result, a line of the day); an agent that is busy gets it when
 * its turn ends, in a new one. The meeting itself is the `MeetingState`.
 * When the PM is unavailable, no turn starts.
 */
export class Team {
  readonly #options: TeamOptions;
  readonly #notes = new Map<string, string>();
  readonly #messageLog: LocalMessageLog;
  #opened = false;
  #key: string | undefined;
  readonly #delivered = new Deliveries();
  #runnerEvents = new RunnerEvents(undefined);
  readonly #current = new Map<string, Turn>();
  readonly #running = new Set<Promise<void>>();
  readonly #waiters = new Waiters();
  readonly #meetingState: MeetingState;
  readonly #messages: TurnMessages;
  readonly #beforeTurn = new Map<string, () => Promise<void>>();
  readonly #closing = new Map<string, string>();
  readonly #unavailable = new UnavailableAgents();
  /** What is queued for the message log and not in it yet. */
  readonly #queued = new Set<QueuedLine>();
  readonly #busy: Busy;
  readonly #toolCalls = new RunningToolCalls();
  #turnsStarted = 0;
  #hearingTurns = 0;
  #nextTurn = 1;
  #persisting: Promise<void> = Promise.resolve();
  /** In a runner process for one agent's turn (`soloTurn`), the only agent that may start a turn; false once it had it. */
  #solo: string | false | undefined;
  readonly #staffing: Staffing;
  readonly #orderPendingNotices: OrderPendingNotices;

  constructor(options: TeamOptions) {
    this.#options = options;
    this.#messageLog = new LocalMessageLog(options.server);
    this.#busy = new Busy({
      roster: options.roster,
      current: (agentId) => this.#current.get(agentId),
      unavailable: this.#unavailable,
      queued: () => this.#queued,
      wantsWork: (agentId) => this.#messages.wantsWork(agentId),
    });
    this.#meetingState = new MeetingState({
      roster: options.roster,
      log: options.log,
      say: (agentId, kind, body, to, onAdded) =>
        this.#say(agentId, kind, body, to, onAdded),
      current: (agentId) => this.#current.get(agentId),
      busy: () => this.#busy.colleagues(),
      unreadReports: () => this.#messages.unreadReports(this.#pm().id),
      unfinished: () => this.#unfinished(),
      pmWaits: () => this.#pmWaits(),
      alone: () => this.#solo !== undefined,
      unavailable: (agentId) => this.#unavailable.has(agentId),
      tellPm: (line) => {
        this.give(this.#pm().id, line);
      },
      addPendingNotice: (agentId, notice) => {
        this.#messages.addPendingNotice(agentId, notice);
      },
      event: (event, agent, fields) => {
        this.#runnerEvents.event(event, agent, fields);
      },
    });
    this.#messages = new TurnMessages({
      messageLog: this.#messageLog,
      delivered: this.#delivered,
      meetingState: this.#meetingState,
      server: options.server,
      runnerEvents: () => this.#runnerEvents,
      nameOf: options.roster.nameOf,
      busy: () => this.#busy.colleagues(),
      waitingOrders: () => this.#orderPendingNotices.waiting,
    });
    this.#staffing = new Staffing({
      options,
      runnerEvents: () => this.#runnerEvents,
      messages: this.#messages,
      drop: (agent) => {
        this.#notes.delete(agent.id);
        this.#unavailable.back(agent.id);
        this.#meetingState.left(agent);
        this.#wakeAll();
      },
    });
    this.#orderPendingNotices = new OrderPendingNotices({
      roster: options.roster,
      messages: this.#messages,
      runnerEvents: () => this.#runnerEvents,
      poke: () => {
        this.#wakeAll();
      },
    });
  }

  get roster(): Roster {
    return this.#options.roster;
  }

  /** The turns in this runner process that only heard speech. */
  get hearingTurns(): number {
    return this.#hearingTurns;
  }

  /** The turns started in this runner process. */
  get turnsStarted(): number {
    return this.#turnsStarted;
  }

  /** Today's message log, as this runner process knows it. */
  messageLog(): readonly MessageLogLine[] {
    return this.#messageLog.lines;
  }

  /** The agents that are unavailable now, with why their last attempt failed. */
  readonly unsolved = () => this.#unavailable.unsolved();

  /**
   * Reads the session's message log and what was delivered to each agent
   * before, and starts the session's runner events. Call it once, after the
   * start.
   */
  async open(): Promise<void> {
    if (this.#opened) return;
    this.#opened = true;
    const { server, folders } = this.#options;
    const teamSessionId = server.teamSessionId;
    if (teamSessionId === undefined) return;
    const key = await this.#messageLog.read(this.#pm().id);
    this.#key = key;
    this.#delivered.load(new DeliveryFile(folders, key, teamSessionId));
    this.#runnerEvents = RunnerEvents.open(this.#options, key, teamSessionId);
    this.#runnerEvents.event("day_open", undefined, {
      teamSession: teamSessionId,
      resumed: this.#delivered.resumed,
    });
    await this.#orderPendingNotices.open(server, this.#delivered);
  }

  /** Marks the end of the day in the runner events, and waits until what was delivered to each agent is saved and the site has the runner events, or cannot be given them. */
  async closed(ended: "closed" | "interrupted"): Promise<void> {
    this.#runnerEvents.event("day_close", undefined, { ended });
    await Promise.all([this.#persist(), this.#runnerEvents.close()]);
  }

  /**
   * True when the agent has started its day: its first turn of the day
   * ended well, or a turn that was interrupted already did work (an entry of
   * its own), which a new agent session would not know of and might do
   * again.
   */
  started(agentId: string): boolean {
    return (
      this.#delivered.started(agentId) || this.#messageLog.hasWorkOf(agentId)
    );
  }

  /** Text that comes first in the agent's first turn of the runner process. */
  noteFor(agentId: string, first: string): void {
    this.#notes.set(agentId, first);
  }

  /** The message log positions delivered to the agent in the session, in this runner process or an earlier one. */
  deliveredBefore(agentId: string): ReadonlySet<number> {
    return this.#delivered.day(agentId).positions;
  }

  /** Runs `hook` before each turn of the agent starts. */
  beforeTurn(agentId: string, hook: () => Promise<void>): void {
    this.#beforeTurn.set(agentId, hook);
  }

  /** The start of the agent's day, with `message` as the line of its first turn. */
  begin(agentId: string, message?: string): void {
    if (message !== undefined) this.#messages.addLine(agentId, message);
    this.#messages.addPendingNotice(agentId, "start");
    this.#wakeAll();
  }

  /** What the runner does for an analyst hired during the session. */
  onHire(hired: (agent: TeamAgent) => void): void {
    this.#staffing.onHire(hired);
  }

  /** A line of the day for the agent, which starts its next turn. */
  give(agentId: string, message: string): void {
    this.#messages.addLine(agentId, message);
    this.#wakeAll();
  }

  /**
   * Wakes the agents, then waits until the day is quiet (every agent idle,
   * nothing that starts a turn, no meeting on; when the PM is unavailable:
   * every agent idle) and the deliveries are saved. Throws on a failure.
   */
  async settle(): Promise<void> {
    this.#wakeAll();
    await this.#waitOrDrain(() => this.#quiet());
  }

  /** One turn of one agent with `prompt`, and no other turn; gives what it wrote. */
  async soloTurn(agentId: string, prompt: string): Promise<string> {
    this.#solo = agentId;
    this.give(agentId, prompt);
    await this.#waitOrDrain(() => this.#current.size === 0);
    return this.#closing.get(agentId) ?? "";
  }

  /** Stops every agent session and waits for the turns to end. */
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
      this.#current.size === 0 &&
      (this.#pmUnavailable() ||
        (!this.#meetingState.meetingOn &&
          this.#options.roster.agents.every((agent) => !this.#wants(agent.id))))
    );
  }

  /** True when something waits that starts the agent's turn; for an agent that is unavailable, only a private message of the PM. */
  #wants(agentId: string): boolean {
    const called = this.#unavailable.called(agentId);
    if (called !== undefined) return called;
    if (this.#messages.wants(agentId)) return true;
    return (
      agentId === this.#pm().id &&
      (this.#meetingState.untoldHand || this.#everyoneHeard())
    );
  }

  /** True when something queued for the message log will start the agent's turn. */
  #awaits(agentId: string): boolean {
    return (
      !this.#unavailable.has(agentId) &&
      [...this.#queued].some((line) => hears(line, agentId))
    );
  }

  /** The PM's colleagues who are in a turn or have something waiting that starts one. */
  #unfinished(): string[] {
    return this.#options.roster.agents
      .filter(
        ({ id, role }) =>
          role !== "pm" &&
          (this.#current.has(id) || this.#wants(id) || this.#awaits(id)),
      )
      .map(({ id }) => id);
  }

  #pmWaits(): boolean {
    const { id } = this.#pm();
    return this.#messages.wants(id) || this.#awaits(id);
  }

  /** A meeting is on, and nothing is left that would go on with it but the PM, for whom nothing else waits. */
  #everyoneHeard(): boolean {
    return (
      this.#meetingState.meetingOn &&
      !this.#meetingState.anyoneCalledOn &&
      !this.#meetingState.untoldHand &&
      this.#solo === undefined &&
      !this.#current.has(this.#pm().id) &&
      !this.#pmWaits() &&
      this.#unfinished().length === 0
    );
  }

  #pmUnavailable(): boolean {
    return this.#unavailable.has(this.#pm().id);
  }

  async #drain(): Promise<void> {
    while (this.#running.size > 0) await Promise.allSettled([...this.#running]);
    await this.#persisting;
  }

  #fail(error: unknown): void {
    const first = this.#waiters.fail(error);
    if (first === undefined) return;
    this.#meetingState.cut();
    this.#options.server.stopWaiting();
    this.#options.sessions.stop(first);
  }

  #pm(): TeamAgent {
    return this.#options.roster.pm();
  }

  #sessionKey(): string {
    return this.#key ?? exchangeDate(new Date(), "America/New_York");
  }

  /** Starts a turn of every idle agent for which something waits. It runs after each change, because what waits for the PM at a meeting depends on all the others. */
  #wakeAll(): void {
    for (const agent of this.#options.roster.agents) this.#wake(agent.id);
    this.#waiters.notify();
  }

  #wake(agentId: string): void {
    if (this.#error !== undefined || this.#current.has(agentId)) return;
    if (this.#pmUnavailable()) return;
    if (this.#solo !== undefined && this.#solo !== agentId) return;
    if (!this.#wants(agentId)) return;
    const turn = newTurn(this.#nextTurn++, this.#options.roster.get(agentId));
    turn.everyoneHeard = turn.agent.role === "pm" && this.#everyoneHeard();
    this.#unavailable.starting(agentId);
    this.#current.set(agentId, turn);
    this.#turnsStarted += 1;
    const run = this.#runTurn(turn);
    this.#running.add(run);
    void run.finally(() => this.#running.delete(run));
  }

  /** Records what an agent said or wrote and delivers it; `onAdded` runs before it is delivered. */
  async #say(
    agentId: string,
    kind: SpokenKind,
    body: string,
    {
      toAgents = [],
      toEveryone = false,
    }: { toAgents?: readonly string[]; toEveryone?: boolean } = {},
    onAdded?: (line: MessageLogLine) => void,
  ): Promise<void> {
    const queued = { agent: agentId, kind, toAgents };
    this.#queued.add(queued);
    await this.#messageLog
      .add(agentId, kind, body, { toAgents, toEveryone }, (line) => {
        this.#runnerEvents.event("entry", agentId, {
          position: line.position,
          kind,
          to: toEveryone ? "everyone" : [...toAgents],
        });
        onAdded?.(line);
        this.#unavailable.delivered(line, this.#pm().id);
        this.#queued.delete(queued);
        this.#wakeAll();
      })
      .finally(() => this.#queued.delete(queued));
    await this.#options.logs.teamSessionChanged();
  }

  /** A turn: from the moment the program decided on it to the end of the agent's work. */
  async #runTurn(turn: Turn): Promise<void> {
    const { agent } = turn;
    const { sessions, metrics, files, log } = this.#options;
    let failure: unknown;
    let ran = false;
    let wrote: string | undefined;
    try {
      await this.#beforeTurn.get(agent.id)?.();
      turn.note = this.#notes.get(agent.id);
      this.#notes.delete(agent.id);
      const composed = await this.#messages.compose(turn);
      const parts = turnParts(turn.note, composed);
      const prompt = turnPrompt(parts);
      // Nothing counts as delivered or given until the agent session starts.
      if (this.#error === undefined) composed.take();
      if (prompt !== "" && this.#error === undefined) {
        ran = true;
        turn.started = Date.now();
        this.#runnerEvents.event("turn_start", agent.id, { turn: turn.id });
        log(`== ${agent.id} starts a turn`);
        const tools = this.#tools(agent);
        wrote = await sessions.run({
          agent,
          prompt,
          parts,
          systemPrompt: this.promptOf(agent.id),
          tools,
          builtInTools: this.builtInTools(),
          allowedTools: allowedNames(tools, this.builtInTools()),
          onBuiltInTool: (name) => {
            this.#runnerEvents.event("tool", agent.id, { name });
            called(turn, name);
          },
          hearing: () => hearing(turn),
          afterFailedAttempt: () => this.#toolCalls.ended(agent.id),
        });
      }
    } catch (error) {
      failure = error;
    }
    if (failure === undefined && wrote !== undefined) {
      try {
        await Promise.all([
          ...(agent.role === "pm" && this.#error === undefined
            ? [this.#meetingState.pmDone(turn)]
            : []),
          this.#close(turn, wrote),
        ]);
      } catch (error) {
        failure = error;
      }
    }
    if (failure instanceof AgentUnavailableError) {
      this.#agentUnavailable(turn, failure);
    } else if (failure !== undefined) {
      this.#giveBack(turn);
      this.#fail(failure);
    }
    if (ran && failure === undefined) this.#unavailable.back(agent.id);
    if (ran) {
      const heard = failure === undefined && hearing(turn);
      if (heard) this.#hearingTurns += 1;
      metrics.turn(agent.id, heard, Date.now() - turn.started);
    } else {
      this.#turnsStarted -= 1;
    }
    if (ran && !hearing(turn)) await files.afterTurn(agent.id);
    if (!ran && failure === undefined && !turn.collected) this.#giveBack(turn);
    if (ran && failure === undefined && turn.start)
      this.#delivered.start(agent.id);
    if (this.#solo === agent.id) this.#solo = false;
    this.#current.delete(agent.id);
    if (ran) {
      this.#runnerEvents.event("turn_end", agent.id, {
        turn: turn.id,
        ...(failure === undefined ? {} : { failed: true }),
      });
    }
    void this.#persist();
    this.#wakeAll();
  }

  /** Writes what was delivered to each agent, less what was delivered to the turns still running. */
  #persist(): Promise<void> {
    this.#persisting = this.#delivered
      .save((agentId) => this.#current.get(agentId)?.delivered)
      .catch((error: unknown) => {
        this.#options.log(
          `   (what each agent was delivered could not be saved: ${error instanceof Error ? error.message : String(error)})`,
        );
      });
    return this.#persisting;
  }

  /**
   * What the agent wrote at the end of a turn: nothing when the turn only
   * heard speech, its report to the PM (`reports`), else its note. Whether a
   * meeting is on is read as the entry is queued, so it agrees with the
   * order of the message log. It is never speech: an agent that the PM
   * called on in this turn and that said nothing with `speak` did not speak.
   */
  async #close(turn: Turn, wrote: string): Promise<void> {
    this.#closing.set(turn.agent.id, wrote);
    this.#meetingState.calledOnUnused(turn);
    turn.closed = hearing(turn);
    if (turn.closed) return;
    const report = reports(turn, this.#meetingState.meetingOn);
    await this.#say(
      turn.agent.id,
      report ? "report" : "note",
      wrote,
      { toAgents: report ? [this.#pm().id] : [] },
      () => {
        turn.closed = true;
      },
    );
  }

  /**
   * Every attempt of the turn failed: what was delivered and given to it
   * waits again, and the agent is unavailable. The PM is told of a
   * colleague; when the PM is unavailable, no turn starts any more and the
   * runner process interrupts the day once the running turns have ended
   * (`finishDay`).
   */
  #agentUnavailable(turn: Turn, error: AgentUnavailableError): void {
    const { agent } = turn;
    this.#giveBack(turn);
    turn.closed = true;
    this.#unavailable.went(agent.id, error.reason);
    this.#runnerEvents.event("agent_unavailable", agent.id, { turn: turn.id });
    this.#options.log(`   ${agent.id} is unavailable: ${error.message}`);
    if (agent.role === "pm") this.#meetingState.cut();
    else {
      this.#meetingState.agentUnavailable(agent);
      const line = agentUnavailableLine(agent, error.reason, error.attempts);
      this.give(this.#pm().id, line);
    }
  }

  #giveBack(turn: Turn): void {
    this.#messages.giveBack(turn);
    if (turn.note !== undefined) this.#notes.set(turn.agent.id, turn.note);
    turn.note = undefined;
  }

  /** The tools an agent gets, the same in every turn. */
  toolsOf(agentId: string): AgentTool[] {
    return this.#tools(this.#options.roster.get(agentId));
  }

  /** The system prompt of an agent. */
  promptOf(agentId: string): string {
    const { roster, language } = this.#options;
    return systemPrompt(roster.get(agentId), language);
  }

  /** The agent process's own tools that an agent session shows. */
  builtInTools(): readonly string[] {
    return this.#options.web !== undefined ? [] : BUILT_IN_TOOLS;
  }

  /** The names that the agent session of `agent` may call. */
  allowedTools(agent: TeamAgent): string[] {
    return allowedNames(this.#tools(agent), this.builtInTools());
  }

  #tools(agent: TeamAgent): AgentTool[] {
    return agentTools(agent, {
      options: this.#options,
      meetingState: this.#meetingState,
      sessionKey: this.#sessionKey(),
      send: async (agentId, message, toAgents) => {
        await this.#say(agentId, "private_message", message, { toAgents });
      },
      afterCall: (name, input, body) => {
        this.#orderPendingNotices.after(agent, name, input, body);
      },
      hire: (input) => this.#staffing.hire(agent, input),
      dismiss: (input) => this.#staffing.dismiss(agent, input),
    }).map((given) =>
      wrapTool(agent.id, given, {
        error: () => this.#error,
        calls: this.#toolCalls,
        called: (name) => {
          this.#runnerEvents.event("tool", agent.id, { name });
          const turn = this.#current.get(agent.id);
          if (turn !== undefined) called(turn, name);
        },
        fail: (error) => {
          this.#fail(error);
        },
      }),
    );
  }
}
