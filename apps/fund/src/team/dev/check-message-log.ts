import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { GOAL } from "../load-opening-facts.ts";
import { messageLogFile } from "../logs-folder.ts";
import {
  EVERYONE,
  isSpeech,
  onMessageLogFile,
  SERVER_SPEAKER,
} from "../on-message-log-file.ts";
import { longDate } from "../run-team-session.ts";
import type { ServerClient } from "../server-client.ts";
import type { TeamFolders } from "../team-folders.ts";
import { markerOf, type Checks } from "./checks.ts";

export const filesSchema = z.object({
  files: z.array(
    z.object({ path: z.string(), content: z.string().optional() }),
  ),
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
  /** The turn threw an error, so its message is given to the agent again. */
  failed?: boolean;
}

/** True when `prompt` starts as the PM's first message in a runner process on `date` does: the date and time, then the fund's goal. */
export function opensPmProcess(prompt: string, date: string): boolean {
  const [first = "", second] = prompt.split("\n\n");
  return first.startsWith(`${longDate(date)}, `) && second === GOAL;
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
 * it made them. The message log file must hold only the minutes and the
 * server's entries, and no note. Neither what the scripted agent got nor any
 * file in `logs/` may name a trader.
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
    "R. the message log file holds any speech in order",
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
    "P. the message log file that the agent reads holds no note",
    leaked.length === 0 && numbered === onFile,
    `${leaked.join(" ")} ${String(numbered)} numbered headings for ${String(onFile)} entries`,
  );

  const logsText = readdirSync(folders.logs, { recursive: true })
    .map((relative) => path.join(folders.logs, String(relative)))
    .filter((full) => statSync(full).isFile())
    .map((full) => readFileSync(full, "utf8"))
    .join("\n");
  checks.check(
    "D. no text the scripted agent got names a trader",
    !/trader/i.test(delivered),
  );
  checks.check("D. no file in logs/ names a trader", !/trader/i.test(logsText));
}

/** An entry that a scripted day expects in the message log: what the agent wrote at the end of a turn. */
export const note = (agent: string, mark = "(no note)"): Expected => [
  agent,
  "note",
  [],
  mark,
];
