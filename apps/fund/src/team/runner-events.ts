import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { z } from "zod";
import { EVENT_FIELD_LENGTH } from "#src/fund/runner/runner-event-item.ts";
import { RunnerEventsReporter } from "./runner-events-reporter.ts";
import type { TeamFolders } from "./team-folders.ts";
import type { AgentContext, SubagentEvent, TeamOptions } from "./types.ts";

/** The names of the runner events of a team session. */
export type RunnerEvent =
  | "day_open"
  | "day_close"
  | "turn_start"
  | "turn_end"
  | "tool"
  | "context"
  | "subagent_start"
  | "subagent_tool"
  | "subagent_end"
  | "entry"
  | "delivered"
  | "called_on"
  | "called_on_unused"
  | "meeting_start"
  | "meeting_end"
  | "order"
  | "agent_unavailable"
  | "hired"
  | "dismissed";

/** Small fields of an event: ids, names, numbers, and the few words that name a sub-agent's task. Never the text of what was said or written. */
export type RunnerEventFields = Record<
  string,
  string | number | boolean | readonly (string | number)[]
>;

/** One line of the runner events file, as `read-runner-events.ts` reads it. */
export const runnerEventLineSchema = z
  .object({
    t: z.string(),
    agent: z.string().optional(),
    event: z.string(),
  })
  .loose();

const REPORT_LIMIT_MS = 5_000;

type RunnerEventsOptions = Pick<
  TeamOptions,
  "folders" | "server" | "roster" | "log"
>;

function holdsTeamSession(
  line: string | undefined,
  teamSessionId: string,
): boolean {
  try {
    return (
      z.object({ teamSession: z.string() }).parse(JSON.parse(line ?? ""))
        .teamSession === teamSessionId
    );
  } catch {
    return false;
  }
}

export function runnerEventsFile(folders: TeamFolders, key: string): string {
  return path.join(folders.agents, `runner-events-${key}.jsonl`);
}

/** The lines of the team session's runner events file, or an empty list when there is no file. */
export function runnerEventLines(folders: TeamFolders, key: string): string[] {
  const file = runnerEventsFile(folders, key);
  return existsSync(file) ? readFileSync(file, "utf8").split("\n") : [];
}

/**
 * The runner events of one team session, for a replay. Each event is one
 * JSON object on a line of `agents/runner-events-<key>.jsonl`, which no
 * agent can read. When the file holds another team session (after the
 * database started over), it is emptied. A resumed team session appends to
 * it.
 */
export class RunnerEvents {
  readonly #file: string | undefined;
  readonly #reporter: RunnerEventsReporter | undefined;
  #closed = false;

  constructor(file: string | undefined, reporter?: RunnerEventsReporter) {
    this.#file = file;
    this.#reporter = reporter;
  }

  /**
   * Opens the team session's runner events, and empties the file when it
   * holds another team session. Each line is also sent to the server, and
   * the runner process never waits for that.
   */
  static open(
    { folders, server, roster, log }: RunnerEventsOptions,
    key: string,
    teamSessionId: string,
  ): RunnerEvents {
    const file = runnerEventsFile(folders, key);
    const first = existsSync(file)
      ? readFileSync(file, "utf8").split("\n", 1)[0]
      : "";
    if (!holdsTeamSession(first, teamSessionId)) writeFileSync(file, "");
    const reporter = new RunnerEventsReporter({
      send: (segment) =>
        server.once(
          "write_events_segment",
          segment,
          roster.pm().id,
          REPORT_LIMIT_MS,
        ),
      log,
    });
    return new RunnerEvents(file, reporter);
  }

  event(
    event: RunnerEvent,
    agent?: string,
    fields: RunnerEventFields = {},
  ): void {
    if (this.#file === undefined) return;
    const t = new Date().toISOString();
    const line = {
      t,
      ...(agent === undefined ? {} : { agent }),
      event,
      ...fields,
    };
    appendFileSync(this.#file, `${JSON.stringify(line)}\n`);
    this.#reporter?.add(t, agent, event, fields);
  }

  /** Records, after each response of the agent, how full its context window is. */
  contextOf(agent: string): (context: AgentContext) => void {
    return (context) => {
      this.event("context", agent, { ...context });
    };
  }

  /** Records what the agent's sub-agents do. The few words that name a sub-agent's task are cut to the length that the site takes. */
  subagentOf(agent: string): (event: SubagentEvent) => void {
    return (subagent) => {
      if (subagent.kind === "start") {
        this.event("subagent_start", agent, {
          subagent: subagent.id,
          type: subagent.type.slice(0, EVENT_FIELD_LENGTH),
          about: subagent.about.slice(0, EVENT_FIELD_LENGTH),
        });
      } else if (subagent.kind === "tool") {
        this.event("subagent_tool", agent, {
          subagent: subagent.id,
          name: subagent.name.slice(0, EVENT_FIELD_LENGTH),
        });
      } else this.event("subagent_end", agent, { subagent: subagent.id });
    };
  }

  /** Records the end of the team session, unless an earlier call did, then sends the site the lines it does not have yet, for 3 seconds at most, and stops reporting. */
  async close(ended: "closed" | "interrupted"): Promise<void> {
    if (!this.#closed) {
      this.#closed = true;
      this.event("day_close", undefined, { ended });
    }
    await this.#reporter?.close();
  }
}
