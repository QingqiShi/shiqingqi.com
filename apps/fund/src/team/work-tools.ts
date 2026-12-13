import { tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import {
  RUNNER_TOOL_INPUTS,
  type RunnerToolName,
} from "#src/fund/runner/runner-tool-inputs.ts";
import { ResearchError } from "#src/research/research-error.ts";
import type { SourceProvider } from "#src/research/types.ts";
import { answer } from "./answer.ts";
import { GET_DATA_DESCRIPTION, GET_DATA_INPUT, getData } from "./get-data.ts";
import type { LogsFolder } from "./logs-folder.ts";
import type { TeamAgent } from "./roster.ts";
import { runInSandbox } from "./run-in-sandbox.ts";
import { MAX_VERSIONED_BYTES } from "./sandboxed-folder.ts";
import type { ServerAnswer, ServerClient } from "./server-client.ts";
import type { FolderSync } from "./synced-folders.ts";
import {
  agentPrivateDir,
  agentWorkspaceDir,
  type TeamFolders,
} from "./team-folders.ts";
import type { AgentTool } from "./team.ts";
import { onMessageLogFile } from "./undelivered.ts";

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
  "get_cash_views",
  "get_scoreboard",
];

/** The server tools that only one role may use. The server enforces this too. */
const BY_ROLE: Record<TeamAgent["role"], readonly RunnerToolName[]> = {
  pm: [
    "get_investor_notes",
    "propose_order",
    "cancel_order",
    "write_case",
    "score_case",
    "write_cash_view",
    "score_cash_view",
    "write_ideal_portfolio",
    "resolve_differences",
  ],
  risk: ["sign_off"],
  analyst: [],
};

/** After one of these, the runner rewrites the orders and today's message log file. */
const ORDER_ACTIONS = new Set<RunnerToolName>([
  "propose_order",
  "cancel_order",
  "sign_off",
]);

const STATUS_NOTE = " get_orders gives the full text of each order.";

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

/** The description of the bash tool: the folders the agent sees and the layout of the team folder. `key` names this session's files. */
function bashDescription(
  agent: TeamAgent,
  folders: TeamFolders,
  key: string,
): string {
  return `Runs a shell command (bash; python3 is installed) and returns the exit code and output. Commands have internet access. The folders:
- ${agentWorkspaceDir(folders, agent.id)}: your workspace, the working directory where every command starts, and your home folder (~). Put here what you can make again: Python virtual environments and installed packages, caches, downloads and intermediate output. Only you can read or write it. It stays on this machine from one session to the next, but the fund keeps no copy of it, so anything in it can be lost.
- ${agentPrivateDir(folders, agent.id)}: your private folder, for your memory and anything you want to keep. Only you can read or write it. You remember nothing from earlier sessions except what is on file, so keep your notes, scripts and working files here, by this full path. The fund saves every version of each document and script in it; a data file (.json, .csv, .parquet and the like) or a file over ${String(MAX_VERSIONED_BYTES / 1024)} kB stays in this folder only, with no saved copy.
- ${folders.files}: the shared team folder, which everyone can read and write. These paths are fixed: thesis.md is the investment thesis and playbook.md is the playbook (only the portfolio manager can write them), risk-policy.md is the risk policy (only the risk officer can write it), and minutes/ holds the minutes of each session, one file per session (this session's is ${folders.files}/minutes/${key}.md). Everyone reads the playbook when they start work. The team organises the rest of the folder. A suggested layout: company-research/ for the analysts' research files, one per company (${folders.files}/company-research/MSFT.md), and investment-memos/ for the investment memos, one per buy recommendation (${folders.files}/investment-memos/${key.slice(0, 10)}-MSFT.md).
- ${folders.logs} (read-only): sessions/ holds one file per session, with a transcript of what was said at that session's meetings, named by the session's date (a second session on a date adds -2, a third -3). This session's file is updated live, so you need not take notes at a meeting. metrics/ holds one file per session, with the metrics of that session: how long each agent worked, which tool calls failed, and token usage. orders.json holds every order with its full rationale and the risk officer's decision. trade-log.json is the trade log, with the corrections of closes. Until the portfolio manager writes this session's ideal portfolio, both leave out the shares, values and text of each order and line, as get_orders and get_trade_log do.
- ${folders.research} (read-only): where get_data saves the data it gives as files.`;
}

function bashTool(
  agent: TeamAgent,
  {
    folders,
    files,
    sessionKey,
  }: { folders: TeamFolders; files: FolderSync; sessionKey: string },
): AgentTool {
  return tool(
    "bash",
    bashDescription(agent, folders, sessionKey),
    {
      command: z.string().min(1),
      stdin: z.string().optional(),
      timeoutSeconds: z.number().int().positive().optional(),
    },
    async ({ command, stdin, timeoutSeconds }) => {
      const window = files.beforeCommand(agent.id, command);
      try {
        const run = await runInSandbox(folders, agent, command, {
          stdin,
          timeoutMs: (timeoutSeconds ?? DEFAULT_COMMAND_SECONDS) * 1000,
        });
        const notes = [
          run.timedOut
            ? `The command was stopped after ${String(timeoutSeconds ?? DEFAULT_COMMAND_SECONDS)} s. Give timeoutSeconds for a longer run.`
            : "",
          run.truncated
            ? "The output was cut. Write long output to a file and read parts of it."
            : "",
        ].filter(Boolean);
        return answer(
          [`exit code: ${String(run.exitCode)}`, run.output, ...notes].join(
            "\n",
          ),
          run.exitCode !== 0,
        );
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
  }: {
    folders: TeamFolders;
    research: SourceProvider;
    server: ServerClient;
  },
): AgentTool {
  return tool(
    "get_data",
    GET_DATA_DESCRIPTION,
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
    afterCall,
  }: { server: ServerClient; logs: LogsFolder; afterCall?: AfterCall },
): AgentTool {
  const spec = RUNNER_TOOL_INPUTS[name];
  const description =
    name === "get_status"
      ? `${spec.description}${STATUS_NOTE}`
      : spec.description;
  return tool(name, description, shapeOf(spec.input), async (input) => {
    const result = await server.call(name, input, agent.id);
    if (ORDER_ACTIONS.has(name)) await logs.ordersChanged();
    // The server gives the shares and weights in each stock once the ideal portfolio is written.
    if (name === "write_ideal_portfolio" && result.ok) await logs.bookChanged();
    const checked = forAgent(name, result);
    if (checked.ok) afterCall?.(name, input, checked.body);
    return answer(checked.body, !checked.ok);
  });
}

const sessionsSchema = z.object({
  teamSessions: z.array(
    z
      .object({
        id: z.string(),
        key: z.string(),
        date: z.string(),
        openedAt: z.string(),
        status: z.string(),
      })
      .loose(),
  ),
});
const messageLogSchema = z.object({
  teamSession: z
    .object({
      id: z.string(),
      key: z.string(),
      date: z.string(),
      openedAt: z.string(),
      status: z.string(),
      minutes: z.string().nullable(),
    })
    .loose(),
  entries: z.array(
    z
      .object({
        agent: z.string(),
        kind: z.string(),
        toEveryone: z.boolean(),
        body: z.string(),
      })
      .loose(),
  ),
});

/**
 * The tools that let an agent read team sessions. They show only what the
 * message log files in the logs folder hold, never a colleague's private
 * messages or working notes.
 */
function sessionTools(
  agent: TeamAgent,
  { server }: { server: ServerClient },
): AgentTool[] {
  return [
    tool(
      "list_sessions",
      "Lists the team's sessions, oldest first. Each has its id, its date, its name in the logs folder, when it began, and whether it is open, was interrupted or has ended.",
      {},
      async () => {
        const result = forAgent(
          "list_team_sessions",
          await server.call("list_team_sessions", {}, agent.id),
        );
        if (!result.ok) return answer(result.body, true);
        return answer({
          sessions: sessionsSchema
            .parse(result.body)
            .teamSessions.map(({ id, key, date, openedAt, status }) => ({
              id,
              name: key,
              date,
              began: openedAt,
              status,
            })),
        });
      },
    ),
    tool(
      "read_session",
      "Returns one session, this one by default. It has the session's minutes, then in order what was said at its meetings and the session's own entries (when work began, was interrupted, resumed and ended). Private messages and working notes are not in it. Give sessionId to read another session; list_sessions lists them.",
      { sessionId: z.uuid().optional() },
      async ({ sessionId }) => {
        const result = forAgent(
          "read_message_log",
          await server.call(
            "read_message_log",
            sessionId === undefined ? {} : { teamSessionId: sessionId },
            agent.id,
          ),
        );
        if (!result.ok) return answer(result.body, true);
        const { teamSession, entries } = messageLogSchema.parse(result.body);
        return answer({
          session: {
            id: teamSession.id,
            name: teamSession.key,
            date: teamSession.date,
            began: teamSession.openedAt,
            status: teamSession.status,
            minutes: teamSession.minutes,
          },
          entries: entries.filter(onMessageLogFile).map((entry) => ({
            from: entry.agent,
            kind: entry.kind,
            body: entry.body,
          })),
        });
      },
    ),
  ];
}

/**
 * The tools an agent uses for its own work: bash, get_data, the session
 * tools, and the server tools for its role. `sessionKey` names this
 * session's files in the folder layout.
 */
export function workTools(
  agent: TeamAgent,
  deps: {
    folders: TeamFolders;
    files: FolderSync;
    research: SourceProvider;
    server: ServerClient;
    logs: LogsFolder;
    sessionKey: string;
    afterCall?: AfterCall;
  },
): AgentTool[] {
  return [
    bashTool(agent, deps),
    getDataTool(agent, deps),
    ...sessionTools(agent, deps),
    ...serverToolsFor(agent.role).map((name) => serverTool(agent, name, deps)),
  ];
}
