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
import type { FolderSync } from "./kept-folders.ts";
import type { PlatformAnswer, PlatformClient } from "./platform-client.ts";
import type { Records } from "./records.ts";
import type { TeamSeat } from "./roster.ts";
import { runInSandbox } from "./run-in-sandbox.ts";
import { MAX_VERSIONED_BYTES } from "./sandboxed-folder.ts";
import {
  seatPrivateDir,
  seatWorkspaceDir,
  type TeamFolders,
} from "./team-folders.ts";
import type { SeatTool } from "./team.ts";
import { onRecordFile } from "./unheard.ts";

/** How long a command of bash may run when the seat gives no time. */
const DEFAULT_COMMAND_SECONDS = 900;

const EVERY_SEAT: readonly RunnerToolName[] = [
  "get_status",
  "get_orders",
  "get_trade_log",
  "get_reminders",
  "set_reminder",
  "cancel_reminder",
];

/** The platform tools that only one role may use; the platform enforces it too. */
const BY_ROLE: Record<TeamSeat["role"], readonly RunnerToolName[]> = {
  pm: ["get_investor_notes", "propose_order", "cancel_order"],
  risk: ["sign_off"],
  analyst: [],
};

/** After these, the host writes the orders and today's record again. */
const ORDER_ACTIONS = new Set<RunnerToolName>([
  "propose_order",
  "cancel_order",
  "sign_off",
]);

const STATUS_NOTE = " get_orders gives the full text of each order.";

/** The platform's tools of a seat with `role`, the same in every working turn. */
export function platformToolsFor(role: TeamSeat["role"]): RunnerToolName[] {
  return [...EVERY_SEAT, ...BY_ROLE[role]];
}

function shapeOf(schema: z.ZodType): z.ZodRawShape {
  if (!(schema instanceof z.ZodObject)) {
    throw new Error("A tool input must be a zod object.");
  }
  return schema.shape;
}

/** The folders a seat sees, with the layout of the team's folder; `key` names this session's files. */
function bashDescription(
  seat: TeamSeat,
  folders: TeamFolders,
  key: string,
): string {
  return `Runs a shell command (bash; python3 is installed) and returns the exit code and output. Commands have internet access. The folders:
- ${seatWorkspaceDir(folders, seat.id)}: your workspace, the working directory where every command starts, and your home folder (~). Put here what you can make again: Python virtual environments and installed packages, caches, downloads and intermediate output. Only you can read or write it. It stays on this machine from one session to the next, but the fund keeps no copy of it, so anything in it can be lost.
- ${seatPrivateDir(folders, seat.id)}: your private folder, for your memory and anything you want to keep. Only you can read or write it. You remember nothing from earlier sessions except what is on file, so keep your notes, scripts and working files here, by this full path. The fund saves every version of each document and script in it; a data file (.json, .csv, .parquet and the like) or a file over ${String(MAX_VERSIONED_BYTES / 1024)} kB stays in this folder only, with no saved copy.
- ${folders.files}: the shared team folder, which everyone can read and write. Some paths in it are fixed: thesis.md is the investment thesis and playbook.md the playbook (only the portfolio manager can write them); risk-policy.md is the risk policy (only the risk officer can write it); minutes/ holds the minutes of each session, one file per session (this session's is ${folders.files}/minutes/${key}.md). Everyone reads the playbook when they start work. The rest of the folder is the team's to organise. A suggested layout: company-research/ for the analysts' research files, one per company (${folders.files}/company-research/MSFT.md), and investment-memos/ for the investment memos, one per buy recommendation (${folders.files}/investment-memos/${key.slice(0, 10)}-MSFT.md).
- ${folders.records} (read-only): meetings/ holds a transcript of what was said at the meetings of each session, one file per session, named by its date (a second session on a date adds -2, a third -3), with this session's updated live, so there is no need to take notes at a meeting; operations/ an operations log, one file per session: how long each member worked, which tool calls failed, and token usage; orders.json every order with its full rationale and the risk officer's decision; trade-log.json the trade log, with the corrections of closes.
- ${folders.research} (read-only): where get_data saves large results.`;
}

function bashTool(
  seat: TeamSeat,
  {
    folders,
    files,
    sessionKey,
  }: { folders: TeamFolders; files: FolderSync; sessionKey: string },
): SeatTool {
  return tool(
    "bash",
    bashDescription(seat, folders, sessionKey),
    {
      command: z.string().min(1),
      stdin: z.string().optional(),
      timeoutSeconds: z.number().int().positive().optional(),
    },
    async ({ command, stdin, timeoutSeconds }) => {
      const window = files.beforeCommand(seat.id, command);
      try {
        const run = await runInSandbox(folders, seat, command, {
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
        await files.afterCommand(seat.id, window);
      }
    },
  );
}

function getDataTool(
  seat: TeamSeat,
  {
    folders,
    research,
    platform,
  }: {
    folders: TeamFolders;
    research: SourceProvider;
    platform: PlatformClient;
  },
): SeatTool {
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
            now: platform.now(),
            platform,
            seatId: seat.id,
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

/** Called after a platform tool of a seat answered yes. */
export type AfterCall = (
  name: RunnerToolName,
  input: unknown,
  body: unknown,
) => void;

/**
 * A platform answer for a seat: a refusal (4xx) is an answer for the seat;
 * an answer that is not JSON, or a 5xx, is a failure of the program.
 */
function forSeat(
  name: RunnerToolName,
  result: PlatformAnswer,
): { ok: boolean; body: unknown } {
  // An answer that is not JSON is an error page of the server, which can
  // hold paths of the program: the seat never sees it.
  if (typeof result.body === "string") {
    throw new Error(
      `The platform answered ${name} with ${result.ok ? "200" : String(result.status)} and a body that is not JSON.`,
    );
  }
  if (!result.ok && result.status >= 500) {
    throw new Error(
      `The platform failed on ${name} with ${String(result.status)}: ${JSON.stringify(result.body).slice(0, 500)}`,
    );
  }
  return { ok: result.ok, body: result.body };
}

/** Calls a platform tool for a seat (`forSeat`). */
export async function callForSeat(
  platform: PlatformClient,
  name: RunnerToolName,
  input: unknown,
  seatId: string,
): Promise<{ ok: boolean; body: unknown }> {
  return forSeat(name, await platform.call(name, input, seatId));
}

function platformTool(
  seat: TeamSeat,
  name: RunnerToolName,
  {
    platform,
    records,
    afterCall,
  }: { platform: PlatformClient; records: Records; afterCall?: AfterCall },
): SeatTool {
  const spec = RUNNER_TOOL_INPUTS[name];
  const description =
    name === "get_status"
      ? `${spec.description}${STATUS_NOTE}`
      : spec.description;
  return tool(name, description, shapeOf(spec.input), async (input) => {
    const result = await platform.call(name, input, seat.id);
    if (ORDER_ACTIONS.has(name)) await records.ordersChanged();
    const checked = forSeat(name, result);
    if (checked.ok) afterCall?.(name, input, checked.body);
    return answer(checked.body, !checked.ok);
  });
}

const sessionsSchema = z.object({
  meetings: z.array(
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
const recordSchema = z.object({
  meeting: z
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
        seat: z.string(),
        kind: z.string(),
        toEveryone: z.boolean(),
        body: z.string(),
      })
      .loose(),
  ),
});

/**
 * The sessions as a seat reads them: what the session files of the records
 * folder hold, never a colleague's messages or working notes.
 */
function sessionTools(
  seat: TeamSeat,
  { platform }: { platform: PlatformClient },
): SeatTool[] {
  return [
    tool(
      "list_sessions",
      "Lists the team's sessions of work, oldest first: each with its id, its date, its name in the records folder, when it began and whether it is open, was cut off or has ended.",
      {},
      async () => {
        const result = forSeat(
          "list_meetings",
          await platform.call("list_meetings", {}, seat.id),
        );
        if (!result.ok) return answer(result.body, true);
        return answer({
          sessions: sessionsSchema
            .parse(result.body)
            .meetings.map(({ id, key, date, openedAt, status }) => ({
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
      "Returns one session, by default this one: its minutes, then in order what was said at its meetings and the session's own entries (when work began, was cut off, carried on and ended). Messages and working notes are not in it. Give sessionId for another session; list_sessions lists them.",
      { sessionId: z.uuid().optional() },
      async ({ sessionId }) => {
        const result = forSeat(
          "read_record",
          await platform.call(
            "read_record",
            sessionId === undefined ? {} : { meetingId: sessionId },
            seat.id,
          ),
        );
        if (!result.ok) return answer(result.body, true);
        const { meeting, entries } = recordSchema.parse(result.body);
        return answer({
          session: {
            id: meeting.id,
            name: meeting.key,
            date: meeting.date,
            began: meeting.openedAt,
            status: meeting.status,
            minutes: meeting.minutes,
          },
          entries: entries.filter(onRecordFile).map((entry) => ({
            from: entry.seat,
            kind: entry.kind,
            body: entry.body,
          })),
        });
      },
    ),
  ];
}

/**
 * The tools of a seat for its own work: the shell, the data, the sessions,
 * and the platform's tools of its role. `sessionKey` names this session's
 * files in the folders' layout.
 */
export function workTools(
  seat: TeamSeat,
  deps: {
    folders: TeamFolders;
    files: FolderSync;
    research: SourceProvider;
    platform: PlatformClient;
    records: Records;
    sessionKey: string;
    afterCall?: AfterCall;
  },
): SeatTool[] {
  return [
    bashTool(seat, deps),
    getDataTool(seat, deps),
    ...sessionTools(seat, deps),
    ...platformToolsFor(seat.role).map((name) =>
      platformTool(seat, name, deps),
    ),
  ];
}
