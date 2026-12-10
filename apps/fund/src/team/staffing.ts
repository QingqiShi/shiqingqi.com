import { z } from "zod";
import { noLongerWithFund } from "./address-problem.ts";
import { answer, type ToolAnswer } from "./answer.ts";
import { analystAgent, type TeamAgent } from "./roster.ts";
import type { RunnerEvents } from "./runner-events.ts";
import { makeAgentFolders } from "./team-folders.ts";
import type { TurnMessages } from "./turn-messages.ts";
import type { TeamOptions } from "./types.ts";
import { callForAgent } from "./work-tools.ts";

const hiredSchema = z.object({
  agent: z.object({ id: z.string(), name: z.string(), brief: z.string() }),
});
const dismissedSchema = z.object({
  agent: z.object({ id: z.string(), name: z.string() }),
});

/** The news line that every other agent gets with its next message when an analyst joins. */
export function joinedLine(agent: Pick<TeamAgent, "id" | "name">): string {
  return `The ${agent.name} (${agent.id}) has joined the team.`;
}

/** The answer to the PM's `hire_analyst` call. */
export function hiredAnswer(agent: Pick<TeamAgent, "id" | "name">): string {
  return `The ${agent.name} has joined. They start work when you send them their first assignment. Their id is ${agent.id}: use it to send them a private message or to call on them.`;
}

/** The answer to the PM's `dismiss_analyst` call. */
export function dismissedAnswer(agent: Pick<TeamAgent, "name">): string {
  return `${noLongerWithFund(agent)} Their files and everything they wrote stay on file.`;
}

interface StaffingDeps {
  options: TeamOptions;
  runnerEvents: () => RunnerEvents;
  messages: TurnMessages;
  /** Clears what the runner holds for a dismissed agent: its note, its unavailable state, its raised hand and the PM's call on it. */
  drop: (agent: Pick<TeamAgent, "id" | "name">) => void;
}

/**
 * Handles the PM's `hire_analyst` and `dismiss_analyst` calls during a
 * runner process. The server does its part first, then the runner does its
 * own, and the PM gets the answer only after both are done.
 */
export class Staffing {
  readonly #deps: StaffingDeps;
  #hired: ((agent: TeamAgent) => void) | undefined;

  constructor(deps: StaffingDeps) {
    this.#deps = deps;
  }

  /** Registers what the runner does for an analyst hired during the session, the same as for an agent at the start. */
  onHire(hired: (agent: TeamAgent) => void): void {
    this.#hired = hired;
  }

  /**
   * The server creates the agent. The runner then makes the analyst's
   * folders, starts syncing its own folder, and gives every other agent a
   * news line about the hire with its next message. The analyst starts work
   * when something arrives for it.
   */
  async hire(pm: TeamAgent, input: unknown): Promise<ToolAnswer> {
    const { options, runnerEvents, messages } = this.#deps;
    const { server, folders, files, roster, log } = options;
    const result = await callForAgent(server, "hire_analyst", input, pm.id);
    if (!result.ok) return answer(result.body, true);
    const agent = analystAgent(hiredSchema.parse(result.body).agent);
    makeAgentFolders(folders, agent.id);
    await files.hire(agent);
    roster.join(agent);
    runnerEvents().event("hired", pm.id, { agent: agent.id });
    log(`   ${pm.id} hires ${agent.id}`);
    for (const other of roster.agents) {
      if (other.id !== pm.id && other.id !== agent.id) {
        messages.addNews(other.id, joinedLine(agent));
      }
    }
    this.#hired?.(agent);
    return answer(hiredAnswer(agent));
  }

  /**
   * Takes effect at once: the analyst starts no more turns, nothing waits
   * for it, its hand drops, and the PM's call on it ends. A turn of the
   * analyst that is running ends as it normally would. Every other agent
   * gets a news line about the dismissal with its next message.
   */
  async dismiss(pm: TeamAgent, input: unknown): Promise<ToolAnswer> {
    const { options, runnerEvents, messages, drop } = this.#deps;
    const { server, roster, log } = options;
    const result = await callForAgent(server, "dismiss_analyst", input, pm.id);
    if (!result.ok) return answer(result.body, true);
    const { agent } = dismissedSchema.parse(result.body);
    roster.leave(agent.id);
    messages.forget(agent.id);
    drop(agent);
    runnerEvents().event("dismissed", pm.id, { agent: agent.id });
    log(`   ${pm.id} dismisses ${agent.id}`);
    for (const other of roster.agents) {
      if (other.id !== pm.id) {
        messages.addNews(other.id, noLongerWithFund(agent));
      }
    }
    return answer(dismissedAnswer(agent));
  }
}
