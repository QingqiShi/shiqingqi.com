import { tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import {
  RUNNER_TOOL_INPUTS,
  type RunnerToolName,
} from "#src/fund/runner/runner-tool-inputs.ts";
import { ResearchError } from "#src/research/research-error.ts";
import type { SourceProvider } from "#src/research/types.ts";
import { answer } from "./answer.ts";
import { universeInForce } from "./data-sets.ts";
import { GET_DATA_DESCRIPTION, GET_DATA_INPUT, getData } from "./get-data.ts";
import type { FolderSync } from "./kept-folders.ts";
import type { PlatformAnswer, PlatformClient } from "./platform-client.ts";
import type { Records } from "./records.ts";
import type { TeamSeat } from "./roster.ts";
import { runInSandbox } from "./run-in-sandbox.ts";
import { seatPrivateDir, type TeamFolders } from "./team-folders.ts";
import type { SeatTool } from "./team.ts";

/** How long a command of bash may run when the seat gives no time. */
const DEFAULT_COMMAND_SECONDS = 900;

const EVERY_SEAT: readonly RunnerToolName[] = [
  "get_status",
  "set_reminder",
  "cancel_reminder",
  "correct_data",
];

/** The platform tools that only one role may use; the platform enforces it too. */
const BY_ROLE: Record<TeamSeat["role"], readonly RunnerToolName[]> = {
  pm: ["propose_order", "cancel_order"],
  risk: ["sign_off"],
  analyst: [],
};

/** After these, the host writes the orders and today's record again. */
const ORDER_ACTIONS = new Set<RunnerToolName>([
  "propose_order",
  "cancel_order",
  "sign_off",
]);

const STATUS_NOTE =
  " The full text of each order is in orders.json in the records folder.";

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

/** The folders a seat sees, with the layout of the team's folder; `date` is the example date. */
function bashDescription(
  seat: TeamSeat,
  folders: TeamFolders,
  date: string,
): string {
  return `Runs a shell command (bash; python3 is installed) and returns the exit code and output. Commands have internet access. The folders:
- ${seatPrivateDir(folders, seat.id)}: your private folder and the working directory. Only you can read or write it, and its contents persist from day to day. You remember nothing from earlier days except what is on file, so keep your notes, working files and scripts here.
- ${folders.files}: the shared team folder, which everyone can read and write. Some paths in it are fixed: thesis.md is the investment thesis and playbook.md the playbook (only the portfolio manager can write them); risk-policy.md is the risk policy (only the risk officer can write it); minutes/ holds each day's minutes, one file per date (today's is ${folders.files}/minutes/${date}.md). Everyone reads the playbook at the start of each day. The rest of the folder is the team's to organise. A suggested layout: company-research/ for the analysts' research files, one per company (${folders.files}/company-research/MSFT.md), and investment-memos/ for the investment memos, one per buy recommendation (${folders.files}/investment-memos/${date}-MSFT.md).
- ${folders.records} (read-only): meetings/ holds a transcript of what was said at each day's meetings, one file per date, with today's updated live, so there is no need to take notes at a meeting; operations/ a daily operations log, one file per date: how long each member worked, which tool calls failed, and token usage; orders.json every order with its full rationale and the risk officer's decision; trade-log.json the trade log; corrections.json the corrections made to the data; universe.json the investment universe.
- ${folders.research} (read-only): where get_data saves large results.`;
}

function bashTool(
  seat: TeamSeat,
  {
    folders,
    files,
    date,
  }: { folders: TeamFolders; files: FolderSync; date: string },
): SeatTool {
  return tool(
    "bash",
    bashDescription(seat, folders, date),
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
            now: new Date(),
            platform,
            seatId: seat.id,
            universe: () => universeInForce(platform, seat.id),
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

/**
 * The tools of a seat for its own work: the shell, the data, and the
 * platform's tools of its role. `date` is the example date of the
 * folders' layout.
 */
export function workTools(
  seat: TeamSeat,
  deps: {
    folders: TeamFolders;
    files: FolderSync;
    research: SourceProvider;
    platform: PlatformClient;
    records: Records;
    date: string;
    afterCall?: AfterCall;
  },
): SeatTool[] {
  return [
    bashTool(seat, deps),
    getDataTool(seat, deps),
    ...platformToolsFor(seat.role).map((name) =>
      platformTool(seat, name, deps),
    ),
  ];
}
