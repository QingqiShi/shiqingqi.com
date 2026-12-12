import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { EMPTY_BODY } from "#src/fund/message-log/empty-body.ts";
import { GOAL } from "../load-opening-facts.ts";
import { messageLogFile } from "../logs-folder.ts";
import { longDate, playbookLine } from "../run-team-session.ts";
import type { ServerClient } from "../server-client.ts";
import type { TeamFolders } from "../team-folders.ts";
import {
  EVERYONE,
  hears,
  isSpeech,
  onMessageLogFile,
  SERVER_SPEAKER,
} from "../undelivered.ts";
import { count, markerOf, type Checks } from "./checks.ts";
import { pm } from "./scripted-team.ts";

export const ordersSchema = z.object({
  orders: z.array(
    z.object({ id: z.string(), signedBy: z.string().nullable() }),
  ),
});
export const filesSchema = z.object({
  files: z.array(z.object({ path: z.string(), content: z.string() })),
});
export const messageLogSchema = z.object({
  teamSession: z.object({
    id: z.string(),
    key: z.string(),
    date: z.string(),
    status: z.string(),
    minutes: z.string().nullable(),
  }),
  entries: z.array(
    z.object({
      position: z.number(),
      agent: z.string(),
      kind: z.string(),
      toAgents: z.array(z.string()),
      toEveryone: z.boolean(),
      body: z.string(),
    }),
  ),
});

/** What one scripted turn got: its message and every tool answer, and what it wrote at the end. */
export interface Received {
  agent: string;
  prompt: string;
  answers: string[];
  /** When each answer came back, by the harness's clock. */
  answeredAt: number[];
  /** When the agent session started and ended, by the harness's clock. */
  start: number;
  end?: number;
  /** What the turn wrote at its end. */
  wrote?: string;
  /** The turn threw an error, so its message is delivered to the agent again. */
  failed?: boolean;
  /** The turn only heard speech, as the runner counted it. */
  hearing?: boolean;
  /** The description of its send_private_message, which lists its colleagues. */
  colleagues?: string;
}

/**
 * True when `prompt` is the start of an agent's first message in a runner
 * process on `date`: the date and time in New York, then the playbook line
 * for the team's folder `files`.
 */
export function opensProcess(
  prompt: string,
  date: string,
  files: string,
): boolean {
  const [first = "", second] = prompt.split("\n\n");
  return (
    first.startsWith(`${longDate(date)}, `) && second === playbookLine(files)
  );
}

/** True when `prompt` starts as the PM's first message in a runner process on `date` does: the date and time, then the fund's goal. */
export function opensPmProcess(prompt: string, date: string): boolean {
  const [first = "", second] = prompt.split("\n\n");
  return first.startsWith(`${longDate(date)}, `) && second === GOAL;
}

/** How the entry with the marker `mark` is delivered to an agent. */
function shownAs(mark: string): string {
  return mark === EMPTY_BODY.report ? mark : `[${mark}]`;
}

/** True when the two turns ran at the same time for a while. */
export function overlap(a: Received, b: Received): boolean {
  return (
    Math.max(a.start, b.start) < Math.min(a.end ?? Infinity, b.end ?? Infinity)
  );
}

export function turnsOf(
  turns: readonly Received[],
  agentId: string,
): Received[] {
  return turns.filter((turn) => turn.agent === agentId);
}

/** The turn's message and every tool answer. */
export function textOf(turn: Received): string {
  return [turn.prompt, ...turn.answers].join("\n");
}

/** What the message log must hold, in order: speaker, kind, addressees, marker. */
export type Expected = [
  string,
  string,
  readonly string[] | typeof EVERYONE,
  string,
];

const toLine = ([agent, kind, to]: Expected) => ({
  agent,
  kind,
  toAgents: to === EVERYONE ? [] : to,
});

/** Each agent's entries in the order it made them. */
function byAgent(entries: readonly Expected[]): Map<string, string[]> {
  const agents = new Map<string, string[]>();
  for (const entry of entries) {
    const own = agents.get(entry[0]) ?? [];
    own.push(JSON.stringify(entry));
    agents.set(entry[0], own);
  }
  return agents;
}

/**
 * Checks the message log of a scripted day, on the server and in `logs/`.
 * The server must hold every entry, with each agent's entries in the order
 * it made them (agents work at the same time, so the whole day has no single
 * order). The message log file must hold only the minutes and what was said
 * at the meetings, and no private message, note or raised hand. Neither what
 * the scripted agents got nor any file in `logs/` may name a trader.
 */
export async function checkMessageLog({
  server,
  folders,
  date,
  pmId,
  nameOf,
  expected,
  received,
  checks,
}: {
  server: ServerClient;
  folders: TeamFolders;
  date: string;
  pmId: string;
  nameOf: (agentId: string) => string;
  expected: readonly Expected[];
  received: readonly Received[];
  checks: Checks;
}): Promise<void> {
  const delivered = received
    .flatMap((turn) => [turn.prompt, ...turn.answers])
    .join("\n");
  const messageLog = messageLogSchema.parse(
    await server.must("read_message_log", {}, pmId),
  );
  const spoken = messageLog.entries.filter(
    (entry) => entry.agent !== SERVER_SPEAKER,
  );
  // The minutes head the message log file.
  const minutesMark =
    messageLog.teamSession.minutes === null
      ? undefined
      : markerOf(messageLog.teamSession.minutes);
  const asStored = spoken.map((entry): Expected => [
    entry.agent,
    entry.kind,
    entry.toEveryone ? EVERYONE : entry.toAgents,
    markerOf(entry.body) ?? entry.body,
  ]);
  const stored = byAgent(asStored);
  const wanted = byAgent(expected);
  const wrongAgents = [...new Set([...stored.keys(), ...wanted.keys()])].filter(
    (agent) =>
      JSON.stringify(stored.get(agent) ?? []) !==
      JSON.stringify(wanted.get(agent) ?? []),
  );
  checks.check(
    "R. the server's message log holds every entry, each agent's in its order, with its kind and addressees",
    wrongAgents.length === 0,
    wrongAgents
      .map(
        (agent) =>
          `${agent}: ${(stored.get(agent) ?? []).join(" ")} | wanted ${(wanted.get(agent) ?? []).join(" ")}`,
      )
      .join("; "),
  );

  const file = readFileSync(
    path.join(folders.logs, "sessions", `${date}.md`),
    "utf8",
  );
  // The file numbers its own entries: the server's and the speech.
  const headings = messageLog.entries
    .filter(onMessageLogFile)
    .flatMap((entry, index) =>
      isSpeech(entry)
        ? [`## ${String(index + 1)}. ${nameOf(entry.agent)} → ${EVERYONE}`]
        : [],
    );
  const fileLines = file.split("\n");
  const wholeLines = messageLogFile(messageLog, nameOf).split("\n");
  const differsAt = wholeLines.findIndex((line, i) => fileLines[i] !== line);
  checks.check(
    "R. the message log file, which the host wrote from the entries it read one write at a time, matches what a single read of the whole message log gives",
    differsAt === -1 && fileLines.length === wholeLines.length,
    differsAt === -1
      ? ""
      : `line ${String(differsAt + 1)}: ${fileLines[differsAt] ?? "(none)"} | wanted ${wholeLines[differsAt]}`,
  );
  const places = headings.map((heading) => file.indexOf(`${heading}\n`));
  checks.check(
    "R. the message log file holds what was said at the meeting, in order",
    places.every((at, i) => at >= 0 && (i === 0 || at > (places[i - 1] ?? 0))),
    headings.filter((_, i) => (places[i] ?? -1) < 0).join(" | "),
  );
  const leaked = expected
    .filter(([, kind]) =>
      [
        "private_message",
        "report",
        "note",
        "hand",
        "hand_down",
        "meeting_start",
        "meeting_end",
      ].includes(kind),
    )
    .map(([, , , mark]) => mark)
    .filter((mark) => mark !== minutesMark && file.includes(`[${mark}]`));
  const numbered = file.match(/^## \d+\. /gm)?.length ?? 0;
  const onFile = messageLog.entries.filter(onMessageLogFile).length;
  checks.check(
    "P. the message log file that every agent reads holds no private message, report, note or raised hand",
    leaked.length === 0 && numbered === onFile,
    `${leaked.join(" ")} ${String(numbered)} numbered headings for ${String(onFile)} entries`,
  );

  const logsText = readdirSync(folders.logs, { recursive: true })
    .map((relative) => path.join(folders.logs, String(relative)))
    .filter((full) => statSync(full).isFile())
    .map((full) => readFileSync(full, "utf8"))
    .join("\n");
  checks.check(
    "D. no text a scripted agent got names a trader",
    !/trader/i.test(delivered),
  );
  checks.check("D. no file in logs/ names a trader", !/trader/i.test(logsText));
}

/**
 * Checks the turns of one runner process. An agent hears an entry written by
 * another agent only when the rule allows it, and then at most once. What an
 * analyst or the risk officer wrote at the end of a turn of work is its
 * report, which reaches the PM and no one else. What any other turn wrote at
 * its end reaches no one: the PM's turns, turns whose only activity was at
 * the meeting, and turns that ended while a meeting was on. With `complete`,
 * it also checks that every agent that worked in the runner process hears
 * every entry it may hear.
 */
export function checkHearing({
  received,
  expected,
  checks,
  label,
  complete = false,
}: {
  received: readonly Received[];
  expected: readonly Expected[];
  checks: Checks;
  label: string;
  complete?: boolean;
}): void {
  const textOf = (agent: string) =>
    received
      .filter((turn) => turn.agent === agent && turn.failed !== true)
      .flatMap((turn) => [turn.prompt, ...turn.answers])
      .join("\n");
  const agents = [...new Set(received.map((turn) => turn.agent))];
  const wrong = agents.flatMap((agent) => {
    const text = textOf(agent);
    return expected
      .filter(([by]) => by !== agent)
      .flatMap((entry) => {
        const n = count(text, shownAs(entry[3]));
        const may = hears(toLine(entry), agent);
        const bad = (may ? n > 1 : n > 0) || (complete && may && n === 0);
        return bad ? [`${agent} ${entry[3]}×${String(n)}`] : [];
      });
  });
  checks.check(
    `${label}: each agent hears only what it may, and at most once${complete ? "; every agent hears all it may" : ""}`,
    wrong.length === 0,
    wrong.join(" "),
  );

  const kindOf = new Map(expected.map(([, kind, , mark]) => [mark, kind]));
  const strayed = received.flatMap((turn) => {
    const mark = turn.wrote === undefined ? undefined : markerOf(turn.wrote);
    if (mark === undefined || turn.failed === true) return [];
    const report = kindOf.get(mark) === "report";
    const reaches = report ? [pm.id] : [];
    return [
      ...(report && turn.agent === pm.id
        ? [`${mark} of ${turn.agent} is a report`]
        : []),
      ...agents
        .filter((other) => other !== turn.agent && !reaches.includes(other))
        .filter((other) => textOf(other).includes(`[${mark}]`))
        .map((other) => `${mark} reached ${other}`),
      ...(complete && report && !textOf(pm.id).includes(`[${mark}]`)
        ? [`${mark} did not reach ${pm.id}`]
        : []),
    ];
  });
  checks.check(
    `${label}: what an analyst or the risk officer writes at the end of a turn of work reaches the PM and no one else; what the PM, or anyone at a meeting, writes at the end of a turn reaches no one`,
    strayed.length === 0,
    strayed.join(" "),
  );
}

/** The entries that a scripted day expects in the message log. */
export const said = (agent: string, mark: string): Expected => [
  agent,
  "said",
  EVERYONE,
  mark,
];
export const note = (agent: string, mark = "(no note)"): Expected => [
  agent,
  "note",
  [],
  mark,
];
/** What an agent other than the PM wrote at the end of a turn of work: its report to the PM. */
export const report = (agent: string, mark: string): Expected => [
  agent,
  "report",
  [pm.id],
  mark,
];
export const message = (agent: string, to: string, mark: string): Expected => [
  agent,
  "private_message",
  [to],
  mark,
];
export const hand = (agent: string): Expected => [
  agent,
  "hand",
  [],
  "Raised a hand.",
];
export const handDown = (agent: string): Expected => [
  agent,
  "hand_down",
  [],
  "Lowered a hand.",
];
/** The PM's first speech began a meeting. */
export const meetingStart = (agent: string): Expected => [
  agent,
  "meeting_start",
  [],
  EMPTY_BODY.meeting_start,
];
/** A meeting ended. */
export const meetingEnd = (agent: string): Expected => [
  agent,
  "meeting_end",
  [],
  EMPTY_BODY.meeting_end,
];
export const idleNotes = (...agents: string[]) =>
  agents.map((agent) => note(agent));
/** The PM hired the analyst; the brief is the entry's body. */
export const hired = (
  agent: string,
  analyst: string,
  mark: string,
): Expected => [agent, "hired", [analyst], mark];
/** The PM dismissed the analyst; the reason is the entry's body. */
export const dismissed = (
  agent: string,
  analyst: string,
  mark: string,
): Expected => [agent, "dismissed", [analyst], mark];
