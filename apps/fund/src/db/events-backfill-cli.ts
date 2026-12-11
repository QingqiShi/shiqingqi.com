import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { Client } from "pg";
import { z } from "zod";
import {
  RUNNER_EVENTS_VERSION,
  runnerEventItem,
  type RunnerEventItem,
} from "#src/fund/runner/runner-event-item.ts";
import { RUNNER_HEADERS } from "#src/fund/runner/runner-headers.ts";
import {
  backfillProcess,
  mergeEvents,
  type RunnerEventRow,
} from "#src/fund/runner-events/backfill-process.ts";
import {
  contextLimitsSchema,
  contextReadings,
} from "#src/fund/runner-events/context-readings.ts";
import type {
  SegmentAnswer,
  SegmentWrite,
} from "#src/fund/streams/write-segment.ts";

const USAGE =
  "Usage: pnpm fund:events backfill --database-url <url> --base-url <url> --secret-file <file> --projects <folder> --limits <file.json> [--team-session <id>] [--dry-run]";
const CALLER = "events-backfill";

const tailSchema = z
  .object({
    name: z.string(),
    fromLine: z.number(),
    toLine: z.number(),
    sealed: z.boolean(),
    etag: z.string(),
  })
  .nullable();
const answerSchema = z.union([
  z.object({ written: z.literal(true), name: z.string(), etag: z.string() }),
  z.object({ written: z.literal(false), tail: tailSchema }),
]);

function log(line: string): void {
  console.log(`[${new Date().toISOString().slice(11, 19)}] ${line}`);
}

/** The rows of `runner_events` and the owners of the agent sessions, read in a read-only transaction. */
async function readRows(databaseUrl: string, teamSession: string | undefined) {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query("begin read only");
    const events = await client.query<{
      team_session_id: string;
      process_started_at: Date;
      line: number;
      at: Date;
      agent: string | null;
      event: string;
      fields: RunnerEventItem["fields"];
    }>(
      `select team_session_id, process_started_at, line, at, agent, event, fields
       from runner_events
       where $1::uuid is null or team_session_id = $1::uuid
       order by team_session_id, process_started_at, at, line`,
      [teamSession ?? null],
    );
    const owners = await client.query<{
      team_session_id: string;
      agent: string;
      agent_session_id: string;
    }>(
      `select distinct team_session_id, agent, agent_session_id
       from transcript_chunks
       where $1::uuid is null or team_session_id = $1::uuid`,
      [teamSession ?? null],
    );
    await client.query("rollback");
    return { events: events.rows, owners: owners.rows };
  } finally {
    await client.end();
  }
}

/** Every agent session's transcript file in a Claude Code `projects` folder, by agent session id. */
function transcriptFiles(projects: string): Map<string, string> {
  const files = new Map<string, string>();
  for (const project of readdirSync(projects, { withFileTypes: true })) {
    if (!project.isDirectory()) continue;
    for (const file of readdirSync(path.join(projects, project.name))) {
      if (file.endsWith(".jsonl")) {
        files.set(file.slice(0, -6), path.join(projects, project.name, file));
      }
    }
  }
  return files;
}

/**
 * `pnpm fund:events backfill` writes the runner events that a server stored
 * as rows of `runner_events`, before runner events were segmented streams,
 * into an events stream per runner process, through the runner interface of
 * the server at `--base-url`. It reads the database at `--database-url` in a
 * read-only transaction and writes no row. A runner process that reported
 * no `context` event also gets the context readings that its agents'
 * Claude Code transcripts in `--projects` give, with the window and
 * compaction point of the rules in `--limits`. It never writes over a
 * segment: a rerun continues the streams that it wrote, and refuses any
 * other stream that holds segments. `--dry-run` reads everything, writes
 * nothing, and prints what it would write.
 */
async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      "database-url": { type: "string" },
      "base-url": { type: "string" },
      "secret-file": { type: "string" },
      projects: { type: "string" },
      limits: { type: "string" },
      "team-session": { type: "string" },
      "dry-run": { type: "boolean", default: false },
    },
  });
  const databaseUrl = values["database-url"];
  const baseUrl = values["base-url"];
  const secretFile = values["secret-file"];
  const projects = values.projects;
  const limitsFile = values.limits;
  if (
    positionals.join(" ") !== "backfill" ||
    databaseUrl === undefined ||
    baseUrl === undefined ||
    secretFile === undefined ||
    projects === undefined ||
    limitsFile === undefined
  ) {
    throw new Error(USAGE);
  }
  const dryRun = values["dry-run"];
  const secret = readFileSync(secretFile, "utf8").trim();
  const limits = contextLimitsSchema.parse(
    JSON.parse(readFileSync(limitsFile, "utf8")),
  );
  const { events, owners } = await readRows(
    databaseUrl,
    values["team-session"],
  );

  const byProcess = new Map<
    string,
    { teamSessionId: string; processStartedAt: Date; rows: RunnerEventRow[] }
  >();
  for (const row of events) {
    const key = `${row.team_session_id}/${String(row.process_started_at.getTime())}`;
    const entry = byProcess.get(key) ?? {
      teamSessionId: row.team_session_id,
      processStartedAt: row.process_started_at,
      rows: [],
    };
    byProcess.set(key, entry);
    entry.rows.push(row);
  }
  const starts = new Map<string, number[]>();
  for (const { teamSessionId, processStartedAt } of byProcess.values()) {
    starts.set(teamSessionId, [
      ...(starts.get(teamSessionId) ?? []),
      processStartedAt.getTime(),
    ]);
  }

  const files = transcriptFiles(projects);
  const missing = owners.filter(
    ({ agent_session_id }) => !files.has(agent_session_id),
  );
  if (missing.length > 0) {
    throw new Error(
      `No transcript in ${projects} for ${String(missing.length)} agent sessions, such as ${missing
        .slice(0, 3)
        .map(({ agent_session_id }) => agent_session_id)
        .join(", ")}.`,
    );
  }
  const readings = contextReadings(
    owners
      .toSorted((a, b) =>
        (files.get(a.agent_session_id) ?? "").localeCompare(
          files.get(b.agent_session_id) ?? "",
        ),
      )
      .map((owner) => ({
        teamSessionId: owner.team_session_id,
        agent: owner.agent,
        lines: readFileSync(files.get(owner.agent_session_id) ?? "", "utf8")
          .split("\n")
          .filter((line) => line !== ""),
      })),
    starts,
    limits,
    new Set(
      [...byProcess]
        .filter(([, { rows }]) => rows.some((row) => row.event === "context"))
        .map(([key]) => key),
    ),
  );

  const totals = { done: 0, wouldWrite: 0, refused: 0, segments: 0 };
  for (const [key, { teamSessionId, processStartedAt, rows }] of byProcess) {
    const hasContext = rows.some((row) => row.event === "context");
    const added = hasContext ? [] : (readings.get(key) ?? []);
    const merged = mergeEvents(rows, added);
    const write = async (
      segment: SegmentWrite<RunnerEventItem>,
    ): Promise<SegmentAnswer> => {
      const response = await fetch(
        `${baseUrl}/api/runner/write_events_segment`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${secret}`,
            "Content-Type": "application/json",
            [RUNNER_HEADERS.agent]: CALLER,
            [RUNNER_HEADERS.teamSession]: teamSessionId,
          },
          body: JSON.stringify({
            v: RUNNER_EVENTS_VERSION,
            processStartedAt: processStartedAt.toISOString(),
            ...segment,
          }),
          signal: AbortSignal.timeout(60_000),
        },
      );
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          `The server answered ${String(response.status)}: ${JSON.stringify(body)}`,
        );
      }
      return answerSchema.parse(body);
    };
    const invalid = runnerEventItem.array().safeParse(merged).error;
    const outcome = invalid
      ? ({
          kind: "refused",
          reason: `an event does not fit the stream: ${z.prettifyError(invalid)}`,
        } as const)
      : await backfillProcess(write, merged, { dryRun });
    const what = `${key}: ${String(rows.length)} rows, ${String(added.length)} context readings${hasContext ? " (it has its own)" : ""}`;
    if (outcome.kind === "refused") {
      totals.refused++;
      log(`${what}; refused, because ${outcome.reason}.`);
      continue;
    }
    totals.segments += outcome.written;
    if (outcome.kind === "would_write") totals.wouldWrite++;
    else totals.done++;
    log(
      `${what}; ${outcome.kind === "would_write" ? "would write" : "wrote"} ${String(outcome.written)} of ${String(outcome.segments)} segments.`,
    );
  }
  log(
    dryRun
      ? `Would write ${String(totals.segments)} segments for ${String(totals.wouldWrite)} runner processes; ${String(totals.refused)} refused.`
      : `Wrote ${String(totals.segments)} segments; ${String(totals.done)} runner processes complete, ${String(totals.refused)} refused.`,
  );
  if (totals.refused > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
