import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import {
  agentSessionId,
  subagentId,
  type TranscriptEntry,
} from "#src/fund/runner/transcript-entry.ts";
import { readClaudeToken } from "./agent-env.ts";
import { subagentTranscripts } from "./find-transcript.ts";
import { Roster } from "./roster.ts";
import {
  appEnv,
  localBaseUrl,
  ServerClient,
  runnerSecret,
} from "./server-client.ts";
import { teamFolders } from "./team-folders.ts";
import {
  TranscriptReporter,
  type WatchedSubagent,
} from "./transcript-reporter.ts";
import { withoutSecrets } from "./without-secrets.ts";

const USAGE =
  "Usage: pnpm fund:transcripts backfill [--base-url <url>] [--secret-file <file>] [--projects <folder>] [--after <instant>] [--before <instant>] [--team-session <id> [--fit]] [--agent <from>=<to>]…";
/** Long enough for any transcript, and below the longest timer delay Node allows. */
const NO_LIMIT_MS = 24 * 3_600_000;

const teamSessionsSchema = z.object({
  teamSessions: z.array(
    z.object({ id: z.string(), key: z.string(), openedAt: z.string() }),
  ),
});
const messageLogSchema = z.object({
  entries: z.array(z.object({ createdAt: z.string() })),
});
const lineSchema = z.object({ cwd: z.string(), timestamp: z.string() });

function log(line: string): void {
  console.log(`[${new Date().toISOString().slice(11, 19)}] ${line}`);
}

interface Transcript {
  file: string;
  agentSessionId: string;
  agent: string;
  subagent: WatchedSubagent | undefined;
  first: number;
  last: number;
}

const subagentMetaSchema = z.object({ toolUseId: subagentId });

/** The sub-agents' transcripts next to the agent session's transcript `started`, each with the times of its first and last line. */
function subagentTranscriptsOf(started: Transcript): Transcript[] {
  return subagentTranscripts(started.file).flatMap((file): Transcript[] => {
    const meta = `${file.slice(0, -".jsonl".length)}.meta.json`;
    if (!existsSync(meta)) return [];
    const parsed = subagentMetaSchema.safeParse(
      JSON.parse(readFileSync(meta, "utf8")),
    );
    const { times } = timesOf(file);
    if (!parsed.success || times.length === 0) return [];
    return [
      {
        file,
        agentSessionId: path.basename(file, ".jsonl").replace(/^agent-/, ""),
        agent: started.agent,
        subagent: {
          id: parsed.data.toolUseId,
          startedBy: started.agentSessionId,
        },
        first: Math.min(...times),
        last: Math.max(...times),
      },
    ];
  });
}

function timesOf(file: string) {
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
  return { lines, times };
}

/** Each agent session's transcript in `projects`, and those of its sub-agents, with its agent (the last part of its working folder path) and the times of its first and last line. */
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
          const { lines, times } = timesOf(file);
          if (lines.length === 0 || times.length === 0) return [];
          return [
            {
              file,
              agentSessionId: id,
              agent: path.basename(lines[0].cwd),
              subagent: undefined,
              first: Math.min(...times),
              last: Math.max(...times),
            },
          ];
        }),
    )
    .flatMap((started) => [started, ...subagentTranscriptsOf(started)])
    .sort((a, b) => a.first - b.first);
}

/**
 * Sends to the server the transcripts already in a team folder's agent
 * home, through the runner's own tool. Each agent session goes to the agent
 * of its working folder, and to the team session that had begun most
 * recently when the agent session began.
 *
 * This dev tool can instead send all transcripts to one team session
 * (`--team-session`), rename agents (`--agent from=to`), and shift their
 * times into the span of that team session's message log (`--fit`), to try
 * the site on a local fund. `--after` and `--before` keep only the agent
 * sessions that began between those instants. An agent session whose
 * stream the server already has gets only the lines after its last
 * segment.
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
      "team-session": { type: "string" },
      fit: { type: "boolean", default: false },
      agent: { type: "string", multiple: true, default: [] },
    },
  });
  if (positionals[0] !== "backfill" || positionals.length !== 1) {
    throw new Error(USAGE);
  }
  if (values.fit && values["team-session"] === undefined) {
    throw new Error("--fit needs --team-session.");
  }
  const renamed = new Map(
    values.agent.map((pair) => {
      const [from, to] = pair.split("=");
      if (!from || !to)
        throw new Error(`--agent takes <from>=<to>, not ${pair}.`);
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
  const server = new ServerClient(baseUrl, secret, { log });
  const pm = new Roster().pm().id;
  const { teamSessions } = teamSessionsSchema.parse(
    await server.must("list_team_sessions", {}, pm),
  );
  const span = async (teamSessionId: string) => {
    const { entries } = messageLogSchema.parse(
      await server.must("read_message_log", { teamSessionId }, pm),
    );
    const times = entries.map((entry) => Date.parse(entry.createdAt));
    if (times.length < 2)
      throw new Error("--fit needs a team session with a message log.");
    return { from: Math.min(...times), to: Math.max(...times) };
  };
  const target = values["team-session"];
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
    const agent = renamed.get(transcript.agent) ?? transcript.agent;
    const teamSession =
      target === undefined
        ? teamSessions.findLast(
            (m) => Date.parse(m.openedAt) <= transcript.first,
          )
        : teamSessions.find((m) => m.id === target);
    if (teamSession === undefined) {
      log(
        `${transcript.agentSessionId} (${agent}): no team session had begun by then; skipped.`,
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
    let writes = 0;
    let denied: string | undefined;
    server.teamSessionId = teamSession.id;
    const reporter = new TranscriptReporter({
      send: async (agentId, segment) => {
        const answer = await server.call(
          "write_transcript_segment",
          segment,
          agentId,
        );
        if (answer.ok) writes += 1;
        else denied = JSON.stringify(answer.body);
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
    reporter.watch(agent, transcript.agentSessionId, transcript.subagent);
    await reporter.close();
    log(
      `${transcript.agentSessionId} (${agent}) to ${teamSession.key}: ${String(writes)} answers${denied === undefined ? "" : `; denied: ${denied}`}.`,
    );
  }
}

main().catch((error: unknown) => {
  log(`FAILED: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
