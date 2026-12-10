import type { PromptPart } from "#src/fund/runner/transcript-entry.ts";
import type { Deliveries } from "./deliveries.ts";
import { emptyDelivered } from "./delivery-file.ts";
import type { LocalMessageLog } from "./local-message-log.ts";
import {
  CALLED_ON_LINE,
  MEETING_ENDED,
  MEETING_RULES,
} from "./meeting-rules.ts";
import type { MeetingState } from "./meeting-state.ts";
import { MidTurns } from "./mid-turns.ts";
import type { RunnerEvents } from "./runner-events.ts";
import type { ServerClient } from "./server-client.ts";
import { signOffRequestFor, signOffResultFor } from "./sign-off-request.ts";
import type { PendingNotice, Delivered, MidTurn, Turn } from "./types.ts";
import {
  arrangeHeard,
  heardLine,
  hears,
  isAddressed,
  undelivered,
  type MessageLogLine,
} from "./undelivered.ts";

/** What is delivered to an agent, in order: the end of a meeting, what the agent heard (each part with who said it to whom), then the runner's lines. */
export interface TurnMessage {
  lead: string[];
  heard: PromptPart[];
  lines: string[];
}

/** The parts of a turn's message: the agent's note when this is its first turn in the runner process, then what is delivered to it. */
export function turnParts(
  note: string | undefined,
  { lead, heard, lines }: TurnMessage,
): PromptPart[] {
  const program = (text: string): PromptPart => ({ kind: "program", text });
  return [
    ...(note === undefined ? [] : [{ kind: "note" as const, text: note }]),
    ...lead.map(program),
    ...heard,
    ...lines.map(program),
  ];
}

/** The message of a turn: its parts, one paragraph each. */
export function turnPrompt(parts: readonly PromptPart[]): string {
  return parts.map((part) => part.text).join("\n\n");
}

/** A heard entry as a part of the message, with its sender and addressees. */
function heardPart(text: string, line: MessageLogLine): PromptPart {
  return {
    kind:
      line.kind === "report" || line.kind === "private_message"
        ? line.kind
        : "said",
    text,
    agent: line.agent,
    to: [...line.toAgents],
    toEveryone: line.toEveryone,
    body: line.body,
  };
}

/** A message composed for a turn. It counts as delivered only once `take` runs. */
export interface Composed extends TurnMessage {
  /** Call this when the agent gets the message in `turn`. All of it then counts as delivered and given. */
  take: () => void;
}

interface TurnMessagesDeps {
  messageLog: LocalMessageLog;
  delivered: Deliveries;
  meetingState: MeetingState;
  server: ServerClient;
  runnerEvents: () => RunnerEvents;
  nameOf: (agentId: string) => string;
  /** The PM's colleagues who are busy: while one is, no meeting begins. */
  busy: () => string[];
  /** The orders that wait for the risk officer, as this runner process knows them. */
  waitingOrders: () => ReadonlySet<string>;
}

/** A busy colleague, and whether a private message or a report of theirs is among those just delivered. */
export interface Busy {
  name: string;
  sent: boolean;
  /** Their report is above, and they are busy again in a new turn. */
  reported?: boolean;
}

export function busyName({ name, sent, reported }: Busy): string {
  if (reported === true) return `${name} (busy again since the report above)`;
  return sent ? `${name} (sent a private message above)` : name;
}

/** The line the portfolio manager gets with its private messages, naming who is busy. It includes the senders of those private messages. */
export function busyLine(busy: readonly Busy[]): string {
  return busy.length > 0
    ? `Busy: ${busy.map(busyName).join(", ")}`
    : "No one is busy.";
}

/**
 * Holds what waits for each agent and composes what is delivered to it. That
 * is the message log entries the agent may hear and has not received, the
 * pending notices the runner has for it (`PendingNotice`), and the lines of
 * the day (the opening, the turn to wrap up).
 */
export class TurnMessages {
  readonly #deps: TurnMessagesDeps;
  readonly #pendingNotices = new Map<string, Set<PendingNotice>>();
  /** How many times each agent's pending notice was added. This lets `compose` keep a notice that is added while the message is composed. */
  readonly #added = new Map<string, number>();
  readonly #dayLines = new Map<string, string[]>();
  /** Changes to the team. They are delivered in the agent's next turn and start no turn themselves. */
  readonly #news = new Map<string, string[]>();
  readonly #midTurns = new MidTurns({
    messages: (turn, held) => this.#midTurnMessages(turn, held),
    delivered: (turn, positions) => {
      this.#deliveredMidTurn(turn, positions);
    },
  });

  constructor(deps: TurnMessagesDeps) {
    this.#deps = deps;
  }

  pendingNotices(agentId: string): ReadonlySet<PendingNotice> {
    return this.#pendingNoticesOf(agentId);
  }

  addPendingNotice(agentId: string, pendingNotices: PendingNotice): void {
    this.#pendingNoticesOf(agentId).add(pendingNotices);
    const key = `${agentId}\0${pendingNotices}`;
    this.#added.set(key, (this.#added.get(key) ?? 0) + 1);
  }

  addLine(agentId: string, message: string): void {
    const lines = this.#dayLines.get(agentId) ?? [];
    lines.push(message);
    this.#dayLines.set(agentId, lines);
  }

  /** A change to the team, delivered in the agent's next turn. It starts no turn by itself. */
  addNews(agentId: string, line: string): void {
    this.#news.set(agentId, [...(this.#news.get(agentId) ?? []), line]);
  }

  /** The agent was dismissed: nothing waits for it any more. */
  forget(agentId: string): void {
    this.#pendingNotices.delete(agentId);
    this.#dayLines.delete(agentId);
    this.#news.delete(agentId);
  }

  /** True when something is waiting that would start a turn for the agent. */
  wants(agentId: string): boolean {
    if (
      [...this.pendingNotices(agentId)].some(
        (pendingNotices) => pendingNotices !== "meetingEnded",
      )
    ) {
      return true;
    }
    if (this.#deps.meetingState.calledOnWaits(agentId)) return true;
    if ((this.#dayLines.get(agentId)?.length ?? 0) > 0) return true;
    const delivered = this.#deps.delivered.day(agentId).positions;
    return this.#deps.messageLog.lines.some(
      (line) => !delivered.has(line.position) && hears(line, agentId),
    );
  }

  /**
   * True when something is waiting that would start a turn of work for the
   * agent: a line of the day, a private message, or a sign-off request with
   * an order not yet delivered to it. A request whose orders were all
   * cancelled starts nothing.
   */
  wantsWork(agentId: string): boolean {
    if ((this.#dayLines.get(agentId)?.length ?? 0) > 0) return true;
    if (this.pendingNotices(agentId).has("signOff")) {
      const { orders } = this.#deps.delivered.session(agentId);
      if ([...this.#deps.waitingOrders()].some((id) => !orders.has(id))) {
        return true;
      }
    }
    const delivered = this.#deps.delivered.day(agentId).positions;
    return undelivered(this.#deps.messageLog.lines, delivered, agentId).some(
      isAddressed,
    );
  }

  /** The agents with a report that was not delivered to `agentId` yet. */
  unreadReports(agentId: string): string[] {
    const delivered = this.#deps.delivered.day(agentId).positions;
    const reports = undelivered(
      this.#deps.messageLog.lines,
      delivered,
      agentId,
    ).filter((line) => line.kind === "report");
    return [...new Set(reports.map((line) => line.agent))];
  }

  /** Takes back what a failed turn was delivered and given, for a later turn. */
  giveBack(turn: Turn): void {
    const agentId = turn.agent.id;
    this.#deps.delivered.takeBack(agentId, turn.delivered);
    turn.delivered = emptyDelivered();
    for (const pendingNotices of turn.taken.pendingNotices)
      this.#pendingNoticesOf(agentId).add(pendingNotices);
    if (turn.taken.lines.length > 0) {
      this.#dayLines.set(agentId, [
        ...turn.taken.lines,
        ...(this.#dayLines.get(agentId) ?? []),
      ]);
    }
    if (turn.taken.news.length > 0) {
      this.#news.set(agentId, [
        ...turn.taken.news,
        ...(this.#news.get(agentId) ?? []),
      ]);
    }
    turn.taken = { pendingNotices: [], lines: [], news: [] };
    this.#deps.meetingState.giveBack(turn);
  }

  #pendingNoticesOf(agentId: string): Set<PendingNotice> {
    const pendingNotices =
      this.#pendingNotices.get(agentId) ?? new Set<PendingNotice>();
    this.#pendingNotices.set(agentId, pendingNotices);
    return pendingNotices;
  }

  #see(turn: Turn, delivered: Delivered): void {
    const agentId = turn.agent.id;
    const before = this.#deps.delivered.session(agentId);
    for (const position of delivered.positions) {
      if (!before.positions.has(position))
        turn.delivered.positions.add(position);
    }
    for (const order of delivered.orders) {
      if (!before.orders.has(order)) turn.delivered.orders.add(order);
    }
    for (const order of delivered.decisions) {
      if (!before.decisions.has(order)) turn.delivered.decisions.add(order);
    }
    this.#deps.delivered.add(agentId, delivered);
    if (delivered.positions.size > 0) {
      this.#deps.runnerEvents().event("delivered", agentId, {
        positions: [...delivered.positions],
      });
    }
  }

  /** The messages that reach the agent during `turn`, until the turn ends. */
  midTurnOf(turn: Turn): MidTurn {
    return this.#midTurns.of(turn);
  }

  /** Tells the agent sessions of running turns that a message may have arrived. */
  arrived(): void {
    this.#midTurns.arrived();
  }

  /**
   * The private messages to the agent that were not delivered to it and that
   * are not in `held`, for the agent during its turn. They come under the
   * heading of private messages, and the PM also gets the line that names
   * who is busy. Undefined when there are none. Reports and speech wait for
   * the start of a turn.
   */
  #midTurnMessages(
    turn: Turn,
    held: ReadonlySet<number>,
  ): { text: string; parts: PromptPart[]; positions: number[] } | undefined {
    const { delivered, messageLog, nameOf } = this.#deps;
    const agentId = turn.agent.id;
    const messages = undelivered(
      messageLog.lines,
      delivered.day(agentId).positions,
      agentId,
    ).filter(
      (line) => line.kind === "private_message" && !held.has(line.position),
    );
    if (messages.length === 0) return undefined;
    const senders = new Set(messages.map((line) => line.agent));
    const parts = arrangeHeard<PromptPart>(
      {
        messages: messages.map((line) =>
          heardPart(heardLine(line, agentId, nameOf), line),
        ),
        busy:
          turn.agent.role === "pm"
            ? {
                kind: "program",
                text: busyLine(
                  this.#deps.busy().map((id) => ({
                    name: nameOf(id),
                    sent: senders.has(id),
                  })),
                ),
              }
            : undefined,
        speech: [],
      },
      (heading) => ({ kind: "heading", text: heading }),
    );
    return {
      text: turnPrompt(parts),
      parts,
      positions: messages.map((line) => line.position),
    };
  }

  /** The agent got the messages at `positions` during `turn`, which makes it a turn of work. */
  #deliveredMidTurn(turn: Turn, positions: readonly number[]): void {
    this.#see(turn, {
      positions: new Set(positions),
      orders: new Set(),
      decisions: new Set(),
    });
    turn.byMeeting = false;
    turn.speechOnly = false;
  }

  /**
   * Composes what has not been delivered to the agent yet, for the start of
   * its turn. `lead` is the end of a meeting. `heard` is the private
   * messages, then the speech, then the hands up; when the agent has not
   * been told how the meeting works yet, it gets the meeting rules among the
   * speech. `lines` are the changes to the team, who is called on, the
   * sign-off request or result, and the lines of the day. Nothing counts as
   * delivered until `take` runs.
   */
  async compose(turn: Turn): Promise<Composed> {
    const { delivered, meetingState, server, nameOf } = this.#deps;
    const agentId = turn.agent.id;
    const pendingNotices = this.#pendingNoticesOf(agentId);
    const added = new Map(
      [...pendingNotices].map((item) => [
        item,
        this.#added.get(`${agentId}\0${item}`),
      ]),
    );
    const has = (item: PendingNotice) => added.has(item);
    const request = has("signOff")
      ? await signOffRequestFor(
          server,
          agentId,
          delivered.session(agentId).orders,
        )
      : undefined;
    const result = has("signOffResult")
      ? await signOffResultFor(
          server,
          agentId,
          delivered.day(agentId).decisions,
        )
      : undefined;
    // Entries already delivered to the agent in this team session, including
    // those delivered in an agent session before an interruption, are never
    // delivered again as new. The agent's first note of the runner process
    // gives them as earlier history.
    const entries = undelivered(
      this.#deps.messageLog.lines,
      delivered.day(agentId).positions,
      agentId,
    );
    const consumed = (item: PendingNotice) =>
      pendingNotices.has(item) &&
      added.get(item) === this.#added.get(`${agentId}\0${item}`);
    // A sign-off request with no order left to deliver is dropped.
    if (has("signOff") && request === undefined && consumed("signOff")) {
      pendingNotices.delete("signOff");
    }
    // Likewise, a sign-off result with no undelivered decision left is dropped.
    if (
      has("signOffResult") &&
      result === undefined &&
      consumed("signOffResult")
    ) {
      pendingNotices.delete("signOffResult");
    }

    const messages = entries.filter(isAddressed);
    const speech = entries.filter((line) => !isAddressed(line));
    const text = (line: MessageLogLine) => heardLine(line, agentId, nameOf);
    const hands = meetingState.handsFor(turn);
    const from = (kind: string) =>
      new Set(
        messages.filter((line) => line.kind === kind).map((line) => line.agent),
      );
    const senders = from("private_message");
    const reporters = from("report");
    const calledOn = meetingState.calledOnWaits(agentId);
    const holder = meetingState.holderLine(turn);
    const rules = meetingState.rulesFor(
      agentId,
      speech.map((line) => line.position),
      calledOn,
    );
    const rulesAt = speech.findIndex((line) => line.position === rules?.before);
    const program = (text: string): PromptPart => ({ kind: "program", text });
    const heard = arrangeHeard<PromptPart>(
      {
        messages: messages.map((line) => heardPart(text(line), line)),
        busy:
          turn.agent.role === "pm"
            ? program(
                busyLine(
                  this.#deps.busy().map((id) => ({
                    name: nameOf(id),
                    sent: senders.has(id),
                    reported: reporters.has(id),
                  })),
                ),
              )
            : undefined,
        speech: speech.map((line) => heardPart(text(line), line)),
        rules:
          rules === undefined
            ? undefined
            : {
                text: program(MEETING_RULES),
                at: rulesAt < 0 ? speech.length : rulesAt,
              },
        hands:
          hands === undefined ? undefined : { kind: "hands", text: hands.line },
      },
      (heading) => ({ kind: "heading", text: heading }),
    );
    const start = has("start");
    const given = [...(this.#dayLines.get(agentId) ?? [])];
    const news = [...(this.#news.get(agentId) ?? [])];
    const lines = [
      ...news,
      ...(calledOn ? [CALLED_ON_LINE] : []),
      ...(holder === undefined ? [] : [holder]),
      ...(request === undefined ? [] : [request.text]),
      ...(result === undefined ? [] : [result.text]),
      ...given,
    ];
    const lead = has("meetingEnded") ? [MEETING_ENDED] : [];

    const take = () => {
      const gave: PendingNotice[] = [];
      if (lead.length > 0) gave.push("meetingEnded");
      if (request !== undefined) gave.push("signOff");
      if (result !== undefined) gave.push("signOffResult");
      if (start) gave.push("start");
      for (const item of gave) {
        if (!consumed(item)) continue;
        pendingNotices.delete(item);
        turn.taken.pendingNotices.push(item);
      }
      if (given.length > 0) {
        this.#dayLines.get(agentId)?.splice(0, given.length);
        turn.taken.lines.push(...given);
      }
      if (news.length > 0) {
        this.#news.get(agentId)?.splice(0, news.length);
        turn.taken.news.push(...news);
      }
      this.#see(turn, {
        positions: new Set(entries.map((line) => line.position)),
        orders: new Set(request?.ids),
        decisions: new Set(result?.decided),
      });
      hands?.take();
      rules?.take(turn);
      if (calledOn) meetingState.calledOnDelivered(turn);
      turn.collected = true;
      turn.start = start;
      turn.byMeeting =
        turn.agent.role !== "pm" &&
        (speech.length > 0 || calledOn) &&
        messages.length === 0 &&
        request === undefined &&
        result === undefined &&
        !start &&
        given.length === 0;
      turn.speechOnly = turn.byMeeting && !calledOn;
    };
    return { lead, heard, lines, take };
  }
}
