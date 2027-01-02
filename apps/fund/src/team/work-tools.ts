import { tool } from "@anthropic-ai/claude-agent-sdk";
import type { HarnessValues } from "@tuja/agent-harness/types";
import { toolDescription } from "@tuja/agent-harness/value-of";
import { z } from "zod";
import {
  isMergedTool,
  MERGED_TOOLS,
  mergedRoute,
  type MergedToolName,
} from "#src/fund/runner/merged-tools.ts";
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

/** The server tools that the portfolio manager calls by their own names. */
const DIRECT_TOOLS = [
  "set_reminder",
  "plan_session",
  "place_order",
  "write_own_case",
  "write_watch_case",
  "write_pass_case",
  "write_view",
  "write_cash_view",
  "write_summary",
  "edit_text",
] as const satisfies readonly RunnerToolName[];

const MERGED_NAMES = Object.keys(MERGED_TOOLS).filter(isMergedTool);

/** After one of these, the runner rewrites the orders and today's message log file. */
const ORDER_ACTIONS = new Set<RunnerToolName>(["place_order", "cancel_order"]);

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

interface ServerToolDeps {
  server: ServerClient;
  logs: LogsFolder;
  folders: TeamFolders;
  afterCall?: AfterCall;
  site: SiteAccess;
  values: HarnessValues;
}

type Answer = ReturnType<typeof answer>;

/** Makes one server call for the agent, with what the runner does after it. */
async function callServer(
  agent: TeamAgent,
  { name, input }: { name: RunnerToolName; input: unknown },
  { server, logs, afterCall }: ServerToolDeps,
): Promise<{ ok: boolean; body: unknown }> {
  const result = await server.call(name, input, agent.id);
  if (ORDER_ACTIONS.has(name)) await logs.ordersChanged();
  const checked = forAgent(name, result);
  if (checked.ok) afterCall?.(name, input, checked.body);
  return checked;
}

/** The answer to a call that the server accepted: its body, and pictures of the pages that show a text that it saved. */
async function savedAnswer(
  name: RunnerToolName,
  body: unknown,
  site: SiteAccess,
): Promise<Answer> {
  const pages = shownOn(name, body);
  if (pages === null) return answer(body);
  return {
    content: [...answer(body).content, ...(await savedTextShown(pages, site))],
  };
}

function directTool(
  agent: TeamAgent,
  name: (typeof DIRECT_TOOLS)[number],
  deps: ServerToolDeps,
): AgentTool {
  return tool(
    name,
    describedTool(deps.values, name),
    shapeOf(RUNNER_TOOL_INPUTS[name].input),
    async (input) => {
      const { ok, body } = await callServer(agent, { name, input }, deps);
      return ok ? savedAnswer(name, body, deps.site) : answer(body, true);
    },
  );
}

async function ranScreen(
  agent: TeamAgent,
  deps: ServerToolDeps,
): Promise<Answer> {
  const { ok, body } = await callServer(
    agent,
    { name: "get_screen", input: {} },
    deps,
  );
  if (!ok) return answer(body, true);
  const paragraphs = await screenParagraphs(body, {
    dir: deps.folders.research,
    ranAt: deps.server.now(),
  });
  return answer(paragraphs.join("\n\n"));
}

/** A tool that stands for several server tools. */
function mergedTool(
  agent: TeamAgent,
  name: MergedToolName,
  deps: ServerToolDeps,
): AgentTool {
  return tool(
    name,
    describedTool(deps.values, name),
    shapeOf(MERGED_TOOLS[name]),
    async (input) => {
      const route = mergedRoute(name, input);
      if ("problem" in route) return answer(route.problem, true);
      const [first, ...others] = route.calls;
      if (first.name === "get_screen") return ranScreen(agent, deps);
      const { ok, body } = await callServer(agent, first, deps);
      if (!ok) return answer(body, true);
      if (name === "run_screen") {
        const stored = await savedAnswer(first.name, body, deps.site);
        const ran = await ranScreen(agent, deps);
        return { ...ran, content: [...stored.content, ...ran.content] };
      }
      if (name !== "get_status") {
        return savedAnswer(first.name, body, deps.site);
      }
      const extras: Record<string, unknown> = {};
      for (const call of others) {
        const more = await callServer(agent, call, deps);
        if (!more.ok) return answer(more.body, true);
        extras[
          call.name === "get_scoreboard" ? "scoreboard" : "notesFromTheInvestor"
        ] = more.body;
      }
      await deps.logs.tradingRead();
      // The notes come first, because a long answer is cut at its end and no other tool gives them.
      return answer({ ...extras, ...z.looseObject({}).parse(body) });
    },
  );
}

/** The description of a server tool, with the limits that it states. */
function describedTool(values: HarnessValues, name: string): string {
  return toolDescription(values, name, {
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
}

/**
 * The tools an agent uses for its own work: bash, get_data, look_at_page,
 * and the tools that call the server.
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
    ...MERGED_NAMES.map((name) => mergedTool(agent, name, { ...deps, site })),
    ...DIRECT_TOOLS.map((name) => directTool(agent, name, { ...deps, site })),
  ];
}
