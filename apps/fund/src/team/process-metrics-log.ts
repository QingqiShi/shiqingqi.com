import type { TurnUsage } from "./usage-report.ts";

export interface AgentMetrics {
  /** All turns, and how many of them only heard speech. */
  turns: { all: number; hearing: number };
  secondsWorked: number;
  toolCalls: Record<string, number>;
  failedToolCalls: Record<string, number>;
  privateMessagesSent: number;
  tokens: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
  };
  costUsd: number;
}

/** The metrics of one runner process of a team session, as stored in `logs/metrics/<key>.json`. They hold numbers and names only. */
export interface ProcessMetrics {
  ended: "closed" | "interrupted";
  durationSeconds: number;
  agents: Record<string, AgentMetrics>;
}

interface AgentTally extends Omit<AgentMetrics, "secondsWorked"> {
  msWorked: number;
}

function count(into: Record<string, number>, name: string): void {
  into[name] = (into[name] ?? 0) + 1;
}

/**
 * Counts what each agent of the team did in one runner process: its turns
 * and how long they took, its tool calls, the private messages it sent and
 * its usage. `AgentSessions` and `Team` record into it. It holds no text of
 * a message, a tool or a prompt.
 */
export class ProcessMetricsLog {
  /** The key that names the team session in the logs (`sessionKeys`). It is known once the team session starts. */
  key: string | undefined;
  readonly #startedAt = Date.now();
  readonly #agents = new Map<string, AgentTally>();
  #finished = false;

  constructor(key?: string) {
    this.key = key;
  }

  #agent(agentId: string): AgentTally {
    let agent = this.#agents.get(agentId);
    if (agent === undefined) {
      agent = {
        turns: { all: 0, hearing: 0 },
        msWorked: 0,
        toolCalls: {},
        failedToolCalls: {},
        privateMessagesSent: 0,
        tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        costUsd: 0,
      };
      this.#agents.set(agentId, agent);
    }
    return agent;
  }

  /** Records a turn of the agent that took `ms` milliseconds; `hearing` is true when the turn only heard speech. */
  turn(agentId: string, hearing: boolean, ms: number): void {
    const agent = this.#agent(agentId);
    agent.turns.all += 1;
    if (hearing) agent.turns.hearing += 1;
    agent.msWorked += ms;
  }

  toolCall(agentId: string, name: string): void {
    count(this.#agent(agentId).toolCalls, name);
  }

  failedToolCall(agentId: string, name: string): void {
    count(this.#agent(agentId).failedToolCalls, name);
  }

  privateMessageSent(agentId: string): void {
    this.#agent(agentId).privateMessagesSent += 1;
  }

  /** Adds the usage of one turn of the agent; each turn is counted once (`turnUsage`). */
  usage(agentId: string, turn: TurnUsage): void {
    const agent = this.#agent(agentId);
    agent.costUsd += turn.costUsd;
    for (const usage of Object.values(turn.modelUsage)) {
      agent.tokens.input += usage.inputTokens;
      agent.tokens.output += usage.outputTokens;
      agent.tokens.cacheRead += usage.cacheReadInputTokens;
      agent.tokens.cacheWrite += usage.cacheCreationInputTokens;
    }
  }

  /** The metrics of this runner process. It returns them once, and undefined on later calls. */
  finish(ended: ProcessMetrics["ended"]): ProcessMetrics | undefined {
    if (this.#finished) return undefined;
    this.#finished = true;
    const agents: Record<string, AgentMetrics> = {};
    for (const [agentId, { msWorked, costUsd, ...agent }] of this.#agents) {
      agents[agentId] = {
        turns: agent.turns,
        secondsWorked: Math.round(msWorked / 1000),
        toolCalls: agent.toolCalls,
        failedToolCalls: agent.failedToolCalls,
        privateMessagesSent: agent.privateMessagesSent,
        tokens: agent.tokens,
        costUsd: Number(costUsd.toFixed(4)),
      };
    }
    return {
      ended,
      durationSeconds: Math.round((Date.now() - this.#startedAt) / 1000),
      agents,
    };
  }
}
