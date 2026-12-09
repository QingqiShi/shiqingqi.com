import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import {
  agentSessionId,
  type TranscriptEntry,
} from "#src/fund/runner/transcript-entry.ts";
import { readClaudeToken } from "./agent-env.ts";
import {
  appEnv,
  localBaseUrl,
  PlatformClient,
  runnerSecret,
} from "./platform-client.ts";
import { Roster } from "./roster.ts";
import { teamFolders } from "./team-folders.ts";
import { TranscriptReporter } from "./transcript-reporter.ts";
import { withoutSecrets } from "./without-secrets.ts";

const USAGE =
  "Usage: pnpm fund:transcripts backfill [--base-url <url>] [--secret-file <file>] [--projects <folder>] [--after <instant>] [--before <instant>] [--meeting <id> [--fit]] [--seat <from>=<to>]…";
/** Long enough for any transcript, and under the longest timer Node keeps. */
const NO_LIMIT_MS = 24 * 3_600_000;

const meetingsSchema = z.object({
  meetings: z.array(
    z.object({ id: z.string(), key: z.string(), openedAt: z.string() }),
  ),
});
const recordSchema = z.object({
  entries: z.array(z.object({ createdAt: z.string() })),
});
const lineSchema = z.object({ cwd: z.string(), timestamp: z.string() });

function log(line: string): void {
  console.log(`[${new Date().toISOString().slice(11, 19)}] ${line}`);
}

interface Transcript {
  file: string;
  agentSessionId: string;
  seat: string;
  first: number;
  last: number;
}

/** Each agent session's transcript in the folder, with its seat (the last part of its working folder) and the times of its first and last line. */
function transcriptsIn(projects: string): Transcript[] {
  return readdirSync(projects, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((project) =>
      readdirSync(path.join(projects, project.name))
        .filter((name) => name.endsWith(".jsonl"))
        .flatMap((name): Transcript[] => {
          const id = name.slice(0, -".jsonl".length);
          if (!agentSessionId.safeParse(id).success) return [];
          const file = path.join(projects, project.name, name);
          const lines = readFileSync(file, "utf8")
            .split("\n")
            .flatMap((raw) => {
              try {
                const parsed = lineSchema.safeParse(JSON.parse(raw));
                return parsed.success ? [parsed.data] : [];
              } catch {
                return [];
              }
            });
          const times = lines
            .map((line) => Date.parse(line.timestamp))
            .filter((time) => !Number.isNaN(time));
          if (lines.length === 0 || times.length === 0) return [];
          return [
            {
              file,
              agentSessionId: id,
              seat: path.basename(lines[0].cwd),
              first: Math.min(...times),
              last: Math.max(...times),
            },
          ];
        }),
    )
    .sort((a, b) => a.first - b.first);
}

/**
 * Gives the platform the transcripts that are already in a team folder's
 * agent home, through the runner's own tool: each agent session goes to
 * the seat of its working folder and to the session that had begun last
 * when it began. A dev tool can send them all to one session instead
 * (`--meeting`), with seats renamed (`--seat from=to`) and their times
 * moved into the span of that session's record (`--fit`), to try the site
 * on a local fund; `--after` and `--before` keep the agent sessions that
 * began in a span. A part the site has already changes nothing.
 */
async function main() {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2).filter((arg) => arg !== "--"),
    allowPositionals: true,
    options: {
      "base-url": { type: "string" },
      "secret-file": { type: "string" },
      projects: { type: "string" },
      after: { type: "string" },
      before: { type: "string" },
      meeting: { type: "string" },
      fit: { type: "boolean", default: false },
      seat: { type: "string", multiple: true, default: [] },
    },
  });
  if (positionals[0] !== "backfill" || positionals.length !== 1) {
    throw new Error(USAGE);
  }
  if (values.fit && values.meeting === undefined) {
    throw new Error("--fit needs --meeting.");
  }
  const renamed = new Map(
    values.seat.map((pair) => {
      const [from, to] = pair.split("=");
      if (!from || !to)
        throw new Error(`--seat takes <from>=<to>, not ${pair}.`);
      return [from, to] as const;
    }),
  );
  const env = appEnv();
  const baseUrl = values["base-url"] ?? localBaseUrl();
  const secret =
    values["secret-file"] === undefined
      ? runnerSecret(env)
      : readFileSync(values["secret-file"], "utf8").trim();
  const secrets = [secret, env.FUND_SEC_USER_AGENT, readClaudeToken()].filter(
    (value): value is string => value !== undefined && value !== "",
  );
  const projects =
    values.projects ??
    path.join(
      teamFolders(env, values["base-url"]).agentHome,
      ".claude",
      "projects",
    );
  const platform = new PlatformClient(baseUrl, secret, { log });
  const chair = new Roster().chair().id;
  const { meetings } = meetingsSchema.parse(
    await platform.must("list_meetings", {}, chair),
  );
  const span = async (meetingId: string) => {
    const { entries } = recordSchema.parse(
      await platform.must("read_record", { meetingId }, chair),
    );
    const times = entries.map((entry) => Date.parse(entry.createdAt));
    if (times.length < 2)
      throw new Error("--fit needs a session with a record.");
    return { from: Math.min(...times), to: Math.max(...times) };
  };
  const target = values.meeting;
  const window = values.fit && target !== undefined ? await span(target) : null;
  const instant = (name: string, value: string | undefined, or: number) => {
    if (value === undefined) return or;
    const time = Date.parse(value);
    if (Number.isNaN(time))
      throw new Error(`--${name} takes an instant, not ${value}.`);
    return time;
  };
  const after = instant("after", values.after, -Infinity);
  const before = instant("before", values.before, Infinity);
  const transcripts = transcriptsIn(projects).filter(
    (transcript) => transcript.first >= after && transcript.first < before,
  );
  if (transcripts.length === 0) {
    log(`No transcript in ${projects} began in that span.`);
    return;
  }
  const first = Math.min(...transcripts.map((t) => t.first));
  const last = Math.max(...transcripts.map((t) => t.last));

  for (const transcript of transcripts) {
    const seat = renamed.get(transcript.seat) ?? transcript.seat;
    const meeting =
      target === undefined
        ? meetings.findLast((m) => Date.parse(m.openedAt) <= transcript.first)
        : meetings.find((m) => m.id === target);
    if (meeting === undefined) {
      log(
        `${transcript.agentSessionId} (${seat}): no session had begun by then; skipped.`,
      );
      continue;
    }
    const retime =
      window === null
        ? undefined
        : (entry: TranscriptEntry): TranscriptEntry => {
            const share =
              last === first
                ? 0
                : (Date.parse(entry.at) - first) / (last - first);
            const at = window.from + share * (window.to - window.from);
            return { ...entry, at: new Date(at).toISOString() };
          };
    let parts = 0;
    let entries = 0;
    let refused: string | undefined;
    platform.meetingId = meeting.id;
    const reporter = new TranscriptReporter({
      send: async (seatId, chunk) => {
        const answer = await platform.call("report_transcript", chunk, seatId);
        if (answer.ok) {
          parts += 1;
          entries += chunk.entries.length;
        } else refused = JSON.stringify(answer.body);
        return answer;
      },
      fileOf: (id) =>
        id === transcript.agentSessionId ? transcript.file : undefined,
      clean: (text) => withoutSecrets(text, secrets),
      log,
      tickMs: NO_LIMIT_MS,
      closeMs: NO_LIMIT_MS,
      mapEntry: retime,
    });
    reporter.watch(seat, transcript.agentSessionId);
    await reporter.close();
    log(
      `${transcript.agentSessionId} (${seat}) to ${meeting.key}: ${String(parts)} parts, ${String(entries)} entries${refused === undefined ? "" : `; refused: ${refused}`}.`,
    );
  }
}

main().catch((error: unknown) => {
  log(`FAILED: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
