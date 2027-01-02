import { tool } from "@anthropic-ai/claude-agent-sdk";
import type { HarnessValues } from "@tuja/agent-harness/types";
import { toolDescription } from "@tuja/agent-harness/value-of";
import { z } from "zod";
import {
  CONCLUSION_MAX_CHARACTERS,
  RUNNER_TOOL_INPUTS,
  IF_WRONG_MAX,
  LINE_NAME_MAX_CHARACTERS,
  LINE_STORY_MAX_CHARACTERS,
  LINE_TITLE_MAX_CHARACTERS,
  STEP_AREA_MAX_CHARACTERS,
  STEP_FIGURE_MAX_CHARACTERS,
  STEP_LABEL_MAX_CHARACTERS,
  VIEW_LINKS_MAX,
  VIEW_STEPS_MAX,
  type RunnerToolName,
} from "#src/fund/runner/runner-tool-inputs.ts";
import { SITE_MAP } from "#src/fund/ui/site-page.ts";
import { ResearchError } from "#src/research/research-error.ts";
import type { SourceProvider } from "#src/research/types.ts";
import { answer } from "./answer.ts";
import { subagentOf } from "./caller-of.ts";
import { DATA_SET_LIST, GET_DATA_INPUT, getData } from "./get-data.ts";
import type { LogsFolder } from "./logs-folder.ts";
import {
  LOOK_AT_PAGE_INPUT,
  lookAtPage,
  savedTextShown,
  type SiteAccess,
} from "./look-at-page.ts";
import type { TeamAgent } from "./roster.ts";
import {
  runInSandbox,
  type SandboxAgent,
  type SandboxRun,
} from "./run-in-sandbox.ts";
import { MAX_VERSIONED_BYTES } from "./sandboxed-folder.ts";
import { screenParagraphs } from "./screen-paragraphs.ts";
import type { ServerAnswer, ServerClient } from "./server-client.ts";
import { shownOn } from "./shown-on.ts";
import type { FolderSync } from "./synced-folders.ts";
import {
  agentPrivateDir,
  agentWorkspaceDir,
  subagentWorkspacesDir,
  type TeamFolders,
} from "./team-folders.ts";
import type { AgentTool } from "./team.ts";

/** How long a bash command may run when the agent gives no timeout. */
const DEFAULT_COMMAND_SECONDS = 900;

const EVERY_AGENT: readonly RunnerToolName[] = [
  "get_status",
  "get_orders",
  "get_trade_log",
  "get_reminders",
  "set_reminder",
  "cancel_reminder",
  "get_cases",
  "get_views",
  "get_cash_views",
  "get_scoreboard",
];

/** The server tools that only the portfolio manager may use. The server enforces this too. */
const BY_ROLE: Record<TeamAgent["role"], readonly RunnerToolName[]> = {
  pm: [
    "get_investor_notes",
    "place_order",
    "cancel_order",
    "write_own_case",
    "write_watch_case",
    "write_pass_case",
    "score_case",
    "write_view",
    "score_view",
    "open_question",
    "update_question",
    "close_question",
    "get_questions",
    "write_cash_view",
    "score_cash_view",
    "write_screen",
    "get_screen",
    "write_summary",
    "edit_text",
    "plan_session",
    "cancel_planned_session",
  ],
};

/** After one of these, the runner rewrites the orders and today's message log file. */
const ORDER_ACTIONS = new Set<RunnerToolName>(["place_order", "cancel_order"]);

/** The server tools for an agent with `role`. They are the same in every working turn. */
export function serverToolsFor(role: TeamAgent["role"]): RunnerToolName[] {
  return [...EVERY_AGENT, ...BY_ROLE[role]];
}

function shapeOf(schema: z.ZodType): z.ZodRawShape {
  if (!(schema instanceof z.ZodObject)) {
    throw new Error("A tool input must be a zod object.");
  }
  return schema.shape;
}

function commandAnswer(run: SandboxRun, timeoutSeconds: number) {
  const notes = [
    run.timedOut
      ? `The command was stopped after ${String(timeoutSeconds)} s. Give timeoutSeconds for a longer run.`
      : "",
    run.truncated
      ? "The output was cut. Write long output to a file and read parts of it."
      : "",
  ].filter(Boolean);
  return answer(
    [`exit code: ${String(run.exitCode)}`, run.output, ...notes].join("\n"),
    run.exitCode !== 0,
  );
}

function bashTool(
  agent: TeamAgent,
  {
    folders,
    files,
    values,
    browser,
  }: {
    folders: TeamFolders;
    files: FolderSync;
    values: HarnessValues;
    browser: boolean;
  },
): AgentTool {
  return tool(
    "bash",
    toolDescription(values, "bash", {
      workspace: agentWorkspaceDir(folders, agent.id),
      privateFolder: agentPrivateDir(folders, agent.id),
      teamFolder: folders.files,
      logsFolder: folders.logs,
      researchFolder: folders.research,
      subagentFolders: subagentWorkspacesDir(folders),
      maxVersionedKb: MAX_VERSIONED_BYTES / 1024,
    }),
    {
      command: z.string().min(1),
      stdin: z.string().optional(),
      timeoutSeconds: z.number().int().positive().optional(),
    },
    async (
      { command, stdin, timeoutSeconds = DEFAULT_COMMAND_SECONDS },
      extra,
    ) => {
      const run = async (by: SandboxAgent) =>
        commandAnswer(
          await runInSandbox(folders, by, command, {
            stdin,
            timeoutMs: timeoutSeconds * 1000,
            browser,
          }),
          timeoutSeconds,
        );
      const subagentId = subagentOf(extra);
      // A sub-agent writes none of the synced files, so its command is the author of none.
      if (subagentId !== undefined) return run({ id: agent.id, subagentId });
      const window = files.beforeCommand(agent.id, command);
      try {
        return await run(agent);
      } finally {
        await files.afterCommand(agent.id, window);
      }
    },
  );
}

function getDataTool(
  agent: TeamAgent,
  {
    folders,
    research,
    server,
    values,
  }: {
    folders: TeamFolders;
    research: SourceProvider;
    server: ServerClient;
    values: HarnessValues;
  },
): AgentTool {
  return tool(
    "get_data",
    toolDescription(values, "get_data", { datasets: DATA_SET_LIST }),
    GET_DATA_INPUT.shape,
    async (input) => {
      try {
        return answer(
          await getData(input, {
            dir: folders.research,
            provider: research,
            now: server.now(),
            server,
            agentId: agent.id,
          }),
        );
      } catch (error) {
        if (!(error instanceof ResearchError)) throw error;
        return answer(
          {
            error: {
              code: error.code,
              message: error.message,
              ...error.details,
            },
          },
          true,
        );
      }
    },
  );
}

/** Called after a server tool call of an agent succeeded. */
export type AfterCall = (
  name: RunnerToolName,
  input: unknown,
  body: unknown,
) => void;

/**
 * Turns a server answer into an answer for the agent. A denial (4xx) goes to
 * the agent. A body that is not JSON, or a 5xx, is a failure of the runner
 * and throws.
 */
function forAgent(
  name: RunnerToolName,
  result: ServerAnswer,
): { ok: boolean; body: unknown } {
  // A body that is not JSON is an error page from the server, which can
  // contain paths on the server. The agent never sees it.
  if (typeof result.body === "string") {
    throw new Error(
      `The server answered ${name} with ${result.ok ? "200" : String(result.status)} and a body that is not JSON.`,
    );
  }
  if (!result.ok && result.status >= 500) {
    throw new Error(
      `The server failed on ${name} with ${String(result.status)}: ${JSON.stringify(result.body).slice(0, 500)}`,
    );
  }
  return { ok: result.ok, body: result.body };
}

/** Calls a server tool for an agent and converts the answer with `forAgent`. */
export async function callForAgent(
  server: ServerClient,
  name: RunnerToolName,
  input: unknown,
  agentId: string,
): Promise<{ ok: boolean; body: unknown }> {
  return forAgent(name, await server.call(name, input, agentId));
}

function serverTool(
  agent: TeamAgent,
  name: RunnerToolName,
  {
    server,
    logs,
    folders,
    afterCall,
    site,
    values,
  }: {
    server: ServerClient;
    logs: LogsFolder;
    folders: TeamFolders;
    afterCall?: AfterCall;
    site: SiteAccess;
    values: HarnessValues;
  },
): AgentTool {
  const description = toolDescription(values, name, {
    maxConclusionCharacters: CONCLUSION_MAX_CHARACTERS,
    maxSteps: VIEW_STEPS_MAX,
    maxLinks: VIEW_LINKS_MAX,
    maxStepLabelCharacters: STEP_LABEL_MAX_CHARACTERS,
    maxStepAreaCharacters: STEP_AREA_MAX_CHARACTERS,
    maxStepFigureCharacters: STEP_FIGURE_MAX_CHARACTERS,
    maxLineNameCharacters: LINE_NAME_MAX_CHARACTERS,
    maxLineTitleCharacters: LINE_TITLE_MAX_CHARACTERS,
    maxLineStoryCharacters: LINE_STORY_MAX_CHARACTERS,
    maxIfWrongSteps: IF_WRONG_MAX,
  });
  const shape = shapeOf(RUNNER_TOOL_INPUTS[name].input);
  return tool(name, description, shape, async (input) => {
    const result = await server.call(name, input, agent.id);
    if (ORDER_ACTIONS.has(name)) await logs.ordersChanged();
    const checked = forAgent(name, result);
    if (!checked.ok) return answer(checked.body, true);
    afterCall?.(name, input, checked.body);
    const pages = shownOn(name, checked.body);
    if (pages !== null) {
      return {
        content: [
          ...answer(checked.body).content,
          ...(await savedTextShown(pages, site)),
        ],
      };
    }
    return name === "get_screen"
      ? answer(
          (
            await screenParagraphs(checked.body, {
              dir: folders.research,
              ranAt: server.now(),
            })
          ).join("\n\n"),
        )
      : answer(checked.body);
  });
}

/**
 * The tools an agent uses for its own work: bash, get_data, look_at_page,
 * and the server tools for its role.
 */
export function workTools(
  agent: TeamAgent,
  deps: {
    folders: TeamFolders;
    files: FolderSync;
    research: SourceProvider;
    server: ServerClient;
    logs: LogsFolder;
    afterCall?: AfterCall;
    values: HarnessValues;
    log: (line: string) => void;
    /** Whether the agents' commands can use a browser. */
    browser: boolean;
  },
): AgentTool[] {
  const site: SiteAccess = {
    access: deps.server.pageAccess(),
    log: deps.log,
  };
  return [
    bashTool(agent, deps),
    getDataTool(agent, deps),
    tool(
      "look_at_page",
      toolDescription(deps.values, "look_at_page", { pages: SITE_MAP }),
      LOOK_AT_PAGE_INPUT.shape,
      ({ path }) => lookAtPage(path, site),
    ),
    ...serverToolsFor(agent.role).map((name) =>
      serverTool(agent, name, { ...deps, site }),
    ),
  ];
}
