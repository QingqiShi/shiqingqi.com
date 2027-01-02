import type { PromptPart } from "#src/fund/runner/transcript-entry.ts";
import {
  allowedNames,
  BUILT_IN_TOOLS,
  agentTools,
  hasBrowser,
  orderAction,
} from "./agent-tools.ts";
import { DeliveryFile } from "./delivery-file.ts";
import { LocalMessageLog } from "./local-message-log.ts";
import { newTurn } from "./new-turn.ts";
import type { MessageLogLine } from "./on-message-log-file.ts";
import type { Roster, TeamAgent } from "./roster.ts";
import { RunnerEvents } from "./runner-events.ts";
import { shownTool } from "./shown-tool.ts";
import { systemPrompt } from "./system-prompt.ts";
import type { AgentTool, TeamOptions, Turn } from "./types.ts";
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

/** The parts of a turn's message: the agent's note when this is its first turn in the runner process, then the runner's lines. */
export function turnParts(
  note: string | undefined,
  lines: readonly string[],
): PromptPart[] {
  return [
    ...(note === undefined ? [] : [{ kind: "note" as const, text: note }]),
    ...lines.map((text): PromptPart => ({ kind: "program", text })),
  ];
}

/** The message of a turn: its parts, one paragraph each. */
export function turnPrompt(parts: readonly PromptPart[]): string {
  return parts.map((part) => part.text).join("\n\n");
}

/**
 * The portfolio manager's agent session in one runner process. The
 * portfolio manager never runs two turns at once. A turn starts when the
 * runner has something for it: the start of the team session, or a line
 * from `give`. When the portfolio manager is unavailable, no turn starts.
 * What it writes at the end of a turn goes into the message log as its note.
 */
export class Team {
  readonly #options: TeamOptions;
  readonly #notes = new Map<string, string>();
  readonly #messageLog: LocalMessageLog;
  #opened = false;
  #startedFile: DeliveryFile | undefined;
  /** The agents whose first turn of the team session succeeded, in this runner process or an earlier one. */
  #started = new Set<string>();
  #runnerEvents = new RunnerEvents(undefined);
  readonly #current = new Map<string, Turn>();
  readonly #running = new Set<Promise<void>>();
  readonly #waiters = new Waiters();
  readonly #beforeTurn = new Map<string, () => Promise<void>>();
  readonly #closing = new Map<string, string>();
  /** For each agent, the start of the team session when it waits, and the lines that wait. */
  readonly #waiting = new Map<string, { start: boolean; lines: string[] }>();
  /** The agents whose turn failed in every attempt, each with the reason. */
  readonly #unavailable = new Map<string, string>();
  readonly #toolCalls = new RunningToolCalls();
  #turnsStarted = 0;
  #nextTurn = 1;
  #persisting: Promise<void> = Promise.resolve();
  /** In a runner process that runs one turn (`soloTurn`), the only agent that may start a turn. False once that agent has had its turn. */
  #solo: string | false | undefined;

  constructor(options: TeamOptions) {
    this.#options = options;
    this.#messageLog = new LocalMessageLog(options.server);
  }

  get roster(): Roster {
    return this.#options.roster;
  }

  /** The turns started in this runner process. */
  get turnsStarted(): number {
    return this.#turnsStarted;
  }

  /** Today's message log, as this runner process knows it. */
  messageLog(): readonly MessageLogLine[] {
    return this.#messageLog.lines;
  }

  /** The agents that are unavailable now, each with the reason its last attempt failed. */
  readonly unsolved = (): { agentId: string; reason: string }[] =>
    [...this.#unavailable].map(([agentId, reason]) => ({ agentId, reason }));

  /** Reads the team session's message log and what was already delivered to each agent, and starts its runner events. Call it once, after the team session has started. */
  async open(): Promise<void> {
    if (this.#opened) return;
    this.#opened = true;
    const { server, folders } = this.#options;
    const teamSessionId = server.teamSessionId;
    if (teamSessionId === undefined) return;
    const key = await this.#messageLog.read(this.#pm());
    this.#startedFile = new DeliveryFile(folders, key, teamSessionId);
    this.#started = this.#startedFile.load();
    this.#runnerEvents = RunnerEvents.open(this.#options, key, teamSessionId);
    this.#runnerEvents.event("day_open", undefined, {
      teamSession: teamSessionId,
      resumed: this.#started.size > 0,
    });
  }

  /** Records the end of the team session in the runner events, unless an earlier call did, then waits until the record of who started is saved and the runner events have reached the site or cannot be sent. */
  async closed(ended: "closed" | "interrupted"): Promise<void> {
    await Promise.all([this.#persist(), this.#runnerEvents.close(ended)]);
  }

  /**
   * True when the agent has started its work for the team session: its first
   * turn ended successfully, or an interrupted turn already did work (it
   * added an entry of its own to the message log). A new agent session would
   * not know about that work and might do it again.
   */
  started(agentId: string): boolean {
    return this.#started.has(agentId) || this.#messageLog.hasWorkOf(agentId);
  }

  /** Text that comes first in the agent's first turn of the runner process. */
  noteFor(agentId: string, first: string): void {
    this.#notes.set(agentId, first);
  }

  /** Runs `hook` before each turn of the agent starts. */
  beforeTurn(agentId: string, hook: () => Promise<void>): void {
    this.#beforeTurn.set(agentId, hook);
  }

  /** Starts the agent's work for the team session, with `message` as the line of its first turn. */
  begin(agentId: string, message?: string): void {
    const waiting = this.#waitingOf(agentId);
    waiting.start = true;
    if (message !== undefined) waiting.lines.push(message);
    this.#wakeAll();
  }

  /** Gives the agent a line, which starts its next turn. */
  give(agentId: string, message: string): void {
    this.#waitingOf(agentId).lines.push(message);
    this.#wakeAll();
  }

  /**
   * Wakes the agents, then waits until the team session is quiet and the
   * record of who started is saved. Quiet means that no agent is in a turn
   * and nothing waits that would start one. When the PM is unavailable,
   * quiet means only that no agent is in a turn. Throws on a failure.
   */
  async settle(): Promise<void> {
    this.#wakeAll();
    await this.#waitOrDrain(() => this.#quiet());
  }

  /** Runs one turn of one agent with `prompt`, and no other turn. Returns what the agent wrote. */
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

  #waitingOf(agentId: string): { start: boolean; lines: string[] } {
    const waiting = this.#waiting.get(agentId) ?? { start: false, lines: [] };
    this.#waiting.set(agentId, waiting);
    return waiting;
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
      (this.#unavailable.has(this.#pm()) ||
        this.#options.roster.agents.every((agent) => !this.#wants(agent.id)))
    );
  }

  /** True when something waits that would start the agent's turn. */
  #wants(agentId: string): boolean {
    const waiting = this.#waiting.get(agentId);
    return waiting !== undefined && (waiting.start || waiting.lines.length > 0);
  }

  async #drain(): Promise<void> {
    while (this.#running.size > 0) await Promise.allSettled([...this.#running]);
    await this.#persisting;
  }

  #fail(error: unknown): void {
    const first = this.#waiters.fail(error);
    if (first === undefined) return;
    this.#options.server.stopWaiting();
    this.#options.sessions.stop(first);
  }

  #pm(): string {
    return this.#options.roster.pm().id;
  }

  /** Starts a turn for every idle agent that has something waiting. */
  #wakeAll(): void {
    for (const agent of this.#options.roster.agents) this.#wake(agent.id);
    this.#waiters.notify();
  }

  #wake(agentId: string): void {
    if (this.#error !== undefined || this.#current.has(agentId)) return;
    if (this.#unavailable.has(this.#pm())) return;
    if (this.#solo !== undefined && this.#solo !== agentId) return;
    if (!this.#wants(agentId)) return;
    const turn = newTurn(this.#nextTurn++, this.#options.roster.get(agentId));
    this.#current.set(agentId, turn);
    this.#turnsStarted += 1;
    const run = this.#runTurn(turn);
    this.#running.add(run);
    void run.finally(() => this.#running.delete(run));
  }

  /** Takes what waits for the agent into `turn`. */
  #take(turn: Turn): string[] {
    const waiting = this.#waitingOf(turn.agent.id);
    turn.start = waiting.start;
    turn.taken = { start: waiting.start, lines: waiting.lines };
    this.#waiting.set(turn.agent.id, { start: false, lines: [] });
    return turn.taken.lines;
  }

  /** Runs a turn, from the moment the runner decides to start it until the agent's work ends. */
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
      // Nothing counts as given until the agent session starts.
      const lines =
        this.#error === undefined
          ? this.#take(turn)
          : [...this.#waitingOf(agent.id).lines];
      const parts = turnParts(turn.note, lines);
      const prompt = turnPrompt(parts);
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
          systemPrompt: this.promptOf(),
          tools,
          builtInTools: this.builtInTools(),
          allowedTools: allowedNames(tools, this.builtInTools()),
          onBuiltInTool: (name) => {
            this.#runnerEvents.event("tool", agent.id, { name });
          },
          onContext: this.#runnerEvents.contextOf(agent.id),
          onSubagent: this.#runnerEvents.subagentOf(agent.id),
          afterFailedAttempt: () => this.#toolCalls.ended(agent.id),
        });
      }
    } catch (error) {
      failure = error;
    }
    if (failure === undefined && wrote !== undefined) {
      try {
        await this.#close(turn, wrote);
      } catch (error) {
        failure = error;
      }
    }
    if (failure instanceof AgentUnavailableError) {
      this.#giveBack(turn);
      this.#unavailable.set(agent.id, failure.reason);
      this.#runnerEvents.event("agent_unavailable", agent.id, {
        turn: turn.id,
      });
      log(`   ${agent.id} is unavailable: ${failure.message}`);
    } else if (failure !== undefined) {
      this.#giveBack(turn);
      this.#fail(failure);
    }
    if (ran && failure === undefined) this.#unavailable.delete(agent.id);
    if (ran) {
      metrics.turn(agent.id, Date.now() - turn.started);
      await files.afterTurn(agent.id);
    } else {
      this.#turnsStarted -= 1;
      if (failure === undefined) this.#giveBack(turn);
    }
    if (ran && failure === undefined && turn.start) {
      this.#started.add(agent.id);
    }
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

  /** Saves which agents have started the team session. It never rejects: it tells `log` when the save fails. */
  #persist(): Promise<void> {
    const file = this.#startedFile;
    if (file === undefined) return this.#persisting;
    this.#persisting = file.save(this.#started).catch((error: unknown) => {
      this.#options.log(
        `   (the record of who started the session could not be saved: ${error instanceof Error ? error.message : String(error)})`,
      );
    });
    return this.#persisting;
  }

  /** Records what the agent wrote at the end of a turn in the message log, as its note. */
  async #close(turn: Turn, wrote: string): Promise<void> {
    this.#closing.set(turn.agent.id, wrote);
    const { agent } = turn;
    await this.#messageLog.add(
      agent.id,
      "note",
      wrote,
      { toAgents: [], toEveryone: false },
      (line) => {
        this.#runnerEvents.event("entry", agent.id, {
          position: line.position,
          kind: "note",
          to: [],
        });
      },
    );
    await this.#options.logs.teamSessionChanged();
  }

  /** What a turn that did not run, or failed, had taken waits again for the next turn. */
  #giveBack(turn: Turn): void {
    const waiting = this.#waitingOf(turn.agent.id);
    waiting.start ||= turn.taken.start;
    waiting.lines = [...turn.taken.lines, ...waiting.lines];
    turn.taken = { start: false, lines: [] };
    if (turn.note !== undefined) this.#notes.set(turn.agent.id, turn.note);
    turn.note = undefined;
  }

  /** The tools an agent gets, the same in every turn. */
  toolsOf(agentId: string): AgentTool[] {
    return this.#tools(this.#options.roster.get(agentId));
  }

  /** The system prompt of the agents. */
  promptOf(): string {
    return systemPrompt(this.#options.values, {
      browser: hasBrowser(this.builtInTools()),
    });
  }

  /** The built-in tools of the Claude Agent SDK that an agent session offers. None when the options give stand-in web tools. */
  builtInTools(): readonly string[] {
    return this.#options.web !== undefined ? [] : BUILT_IN_TOOLS;
  }

  /** The names that the agent's agent session may call. */
  allowedTools(agent: TeamAgent): string[] {
    return allowedNames(this.#tools(agent), this.builtInTools());
  }

  #tools(agent: TeamAgent): AgentTool[] {
    return agentTools(agent, {
      options: this.#options,
      afterCall: (name, input, body) => {
        const done = orderAction(name, input, body);
        if (done !== undefined) {
          this.#runnerEvents.event("order", agent.id, done);
        }
      },
    }).map((given) =>
      wrapTool(agent.id, given, {
        error: () => this.#error,
        calls: this.#toolCalls,
        called: (name, input) => {
          this.#runnerEvents.event("tool", agent.id, {
            name: shownTool(name, input),
          });
        },
        fail: (error) => {
          this.#fail(error);
        },
      }),
    );
  }
}
