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

/** What the other agents are told, with their next thing, when an analyst joins. */
export function joinedLine(agent: Pick<TeamAgent, "id" | "name">): string {
  return `The ${agent.name} (${agent.id}) has joined the team.`;
}

/** What the portfolio manager's hire answers. */
export function hiredAnswer(agent: Pick<TeamAgent, "id" | "name">): string {
  return `The ${agent.name} has joined. They start work when you send them their first assignment. Their id is ${agent.id}: use it to send them a private message or to call on them.`;
}

/** What the portfolio manager's dismissal answers. */
export function dismissedAnswer(agent: Pick<TeamAgent, "name">): string {
  return `${noLongerWithFund(agent)} Their files and everything they wrote stay on file.`;
}

interface StaffingDeps {
  options: TeamOptions;
  runnerEvents: () => RunnerEvents;
  messages: TurnMessages;
  /** Ends everything of an agent that was dismissed: its note, its unavailable state, its hand and the PM's call on it. */
  drop: (agent: Pick<TeamAgent, "id" | "name">) => void;
}

/**
 * The PM's hires and dismissals during a runner process, as tools of the
 * runner around the server's: the answer is true only once the runner has
 * done its part.
 */
export class Staffing {
  readonly #deps: StaffingDeps;
  #hired: ((agent: TeamAgent) => void) | undefined;

  constructor(deps: StaffingDeps) {
    this.#deps = deps;
  }

  /** What the runner does for an analyst hired during the session, as for an agent at the start. */
  onHire(hired: (agent: TeamAgent) => void): void {
    this.#hired = hired;
  }

  /**
   * The server makes the agent, then the analyst gets its folders and the
   * sync of its own folder, and every other agent is told with its next
   * thing. The analyst starts work when something arrives for it.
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
   * At once: no turn of the analyst starts again, nothing waits for it,
   * its hand drops, and if the PM called on it, that call ends. A turn of
   * it that is running ends as it would. Every other agent is told with
   * its next thing.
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
