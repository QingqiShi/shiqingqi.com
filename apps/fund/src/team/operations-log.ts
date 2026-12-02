import type { TurnUsage } from "./usage-report.ts";

export interface MemberOperations {
  /** Every turn, and of these the turns that only heard speech. */
  turns: { all: number; hearing: number };
  secondsWorked: number;
  toolCalls: Record<string, number>;
  failedToolCalls: Record<string, number>;
  messagesSent: number;
  tokens: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
  };
  costUsd: number;
}

/** One run of a session in `records/operations/<key>.json`: numbers and names only. */
export interface OperationsRun {
  ended: "closed" | "interrupted";
  durationSeconds: number;
  members: Record<string, MemberOperations>;
}

interface Member extends Omit<MemberOperations, "secondsWorked"> {
  msWorked: number;
}

function count(into: Record<string, number>, name: string): void {
  into[name] = (into[name] ?? 0) + 1;
}

/**
 * What each member of the team did in one run: its turns and how long they
 * took, its tool calls, the messages it sent and its usage. `AgentSessions`
 * and `Team` feed it; it holds no text of a message, a tool or a prompt.
 */
export class OperationsLog {
  /** The session's name in the records (`sessionKeys`), known from the start of the session. */
  key: string | undefined;
  readonly #startedAt = Date.now();
  readonly #members = new Map<string, Member>();
  #finished = false;

  constructor(key?: string) {
    this.key = key;
  }

  #member(seatId: string): Member {
    let member = this.#members.get(seatId);
    if (member === undefined) {
      member = {
        turns: { all: 0, hearing: 0 },
        msWorked: 0,
        toolCalls: {},
        failedToolCalls: {},
        messagesSent: 0,
        tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        costUsd: 0,
      };
      this.#members.set(seatId, member);
    }
    return member;
  }

  /** A turn that took `ms` of the seat's own work; `hearing` when it only heard speech. */
  turn(seatId: string, hearing: boolean, ms: number): void {
    const member = this.#member(seatId);
    member.turns.all += 1;
    if (hearing) member.turns.hearing += 1;
    member.msWorked += ms;
  }

  toolCall(seatId: string, name: string): void {
    count(this.#member(seatId).toolCalls, name);
  }

  failedToolCall(seatId: string, name: string): void {
    count(this.#member(seatId).failedToolCalls, name);
  }

  messageSent(seatId: string): void {
    this.#member(seatId).messagesSent += 1;
  }

  /** What one turn of the seat used, each turn counted once (`turnUsage`). */
  usage(seatId: string, turn: TurnUsage): void {
    const member = this.#member(seatId);
    member.costUsd += turn.costUsd;
    for (const usage of Object.values(turn.modelUsage)) {
      member.tokens.input += usage.inputTokens;
      member.tokens.output += usage.outputTokens;
      member.tokens.cacheRead += usage.cacheReadInputTokens;
      member.tokens.cacheWrite += usage.cacheCreationInputTokens;
    }
  }

  /** The run's entry, given once: undefined when it was given already. */
  finish(ended: OperationsRun["ended"]): OperationsRun | undefined {
    if (this.#finished) return undefined;
    this.#finished = true;
    const members: Record<string, MemberOperations> = {};
    for (const [seatId, { msWorked, costUsd, ...member }] of this.#members) {
      members[seatId] = {
        turns: member.turns,
        secondsWorked: Math.round(msWorked / 1000),
        toolCalls: member.toolCalls,
        failedToolCalls: member.failedToolCalls,
        messagesSent: member.messagesSent,
        tokens: member.tokens,
        costUsd: Number(costUsd.toFixed(4)),
      };
    }
    return {
      ended,
      durationSeconds: Math.round((Date.now() - this.#startedAt) / 1000),
      members,
    };
  }
}
