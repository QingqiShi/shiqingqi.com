import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { TeamFolders } from "./team-folders.ts";

/** The name of the folder where Claude Code stores the transcripts of agent sessions that work in `dir`. */
function projectName(dir: string): string {
  return dir.replaceAll(/[^a-zA-Z0-9]/g, "-");
}

/**
 * Moves `from` to `to` and never copies, because the sandbox names only
 * the new path. When both exist, it moves what `to` lacks into `to`, folder
 * by folder, and removes `from` once it is empty.
 */
function moveInto(from: string, to: string): void {
  if (!existsSync(from)) return;
  if (!existsSync(to)) {
    renameSync(from, to);
    return;
  }
  if (!statSync(from).isDirectory() || !statSync(to).isDirectory()) return;
  for (const name of readdirSync(from)) {
    moveInto(path.join(from, name), path.join(to, name));
  }
  try {
    rmdirSync(from);
  } catch {
    // An entry of the same name was in both folders. The one in `to`, the newer, stays.
  }
}

const jsonObject = z.record(z.string(), z.unknown());

function rename(
  value: Record<string, unknown>,
  names: Record<string, string>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [names[key] ?? key, item]),
  );
}

const RENAMED_EVENTS: Record<string, string> = {
  shown: "delivered",
  floor: "called_on",
  floor_unused: "called_on_unused",
  seat_down: "agent_unavailable",
};

/** Converts a line of an earlier runner's `seats/timeline-<key>.jsonl` to a line of `runner-events-<key>.jsonl`. */
export function runnerEventLineOf(line: string): string {
  if (line === "") return line;
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return line;
  }
  const read = jsonObject.safeParse(parsed);
  if (!read.success) return line;
  const event = rename(read.data, {
    seat: "agent",
    meeting: "teamSession",
    ...(read.data.event === "floor" ? { shown: "delivered" } : {}),
  });
  if (typeof event.event === "string") {
    event.event = RENAMED_EVENTS[event.event] ?? event.event;
  }
  if (event.event === "entry" && event.kind === "message") {
    event.kind = "private_message";
  }
  if (event.event === "tool" && event.name === "send_message") {
    event.name = "send_private_message";
  }
  return JSON.stringify(event);
}

const oldDeliveriesSchema = z.object({
  meeting: z.string(),
  seen: z.record(z.string(), z.unknown()),
  started: z.array(z.string()),
});

const oldMetricsSchema = z.object({
  session: z.string(),
  runs: z.array(
    z
      .object({
        members: z.record(
          z.string(),
          z.object({ messagesSent: z.number() }).loose(),
        ),
      })
      .loose(),
  ),
});

/** Renames each file in `dir` whose name starts with `from` so that it starts with `to`, and replaces its content with what `convert` returns. */
function convertFiles(
  dir: string,
  from: string,
  to: string,
  convert: (text: string) => string,
): void {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (!name.startsWith(from)) continue;
    const file = path.join(dir, name);
    const target = path.join(dir, to + name.slice(from.length));
    if (target === file) {
      writeFileSync(file, convert(readFileSync(file, "utf8")));
      continue;
    }
    if (!existsSync(target)) {
      writeFileSync(target, convert(readFileSync(file, "utf8")));
    }
    rmSync(file);
  }
}

/**
 * What the former team left where the agents can read it: the team's files,
 * the agents' own folders (`work/` is their earlier name) and workspaces,
 * and the copies of its sessions, orders, trade log and metrics in `logs/`.
 */
const FORMER_TEAM_ENTRIES = [
  "files",
  "private",
  "work",
  "workspace",
  "logs/sessions",
  "logs/orders.json",
  "logs/trade-log.json",
  "logs/metrics",
];

/** The file in `former-team/` that names the cutover of the latest move. */
const MOVED = ".moved";

/** The cutover of the latest move; undefined before the first, or after the move of `0017_former_team_archive`, which wrote no name. */
export function movedCutover(
  folders: Pick<TeamFolders, "formerTeam">,
): string | undefined {
  try {
    const name = readFileSync(path.join(folders.formerTeam, MOVED), "utf8");
    return /^[0-9a-z_]+$/.test(name) ? name : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Moves what the former team left into `former-team/<cutover>/`, which no
 * sandbox can read, and returns whether it moved. It moves once for each
 * cutover, the migration that marked every row on the server as the former
 * team's. Call it only once the server keeps those rows from the agents: a
 * copy left in place would stay readable, and the sync would save it again
 * as a new version. It renames each entry whole and opens no path inside
 * it, because an agent can plant a link there. Nothing is deleted. It
 * creates again the folders that `makeTeamFolders` creates at the top.
 */
export function moveFormerTeamAside(
  folders: TeamFolders,
  cutover: string,
): boolean {
  if (movedCutover(folders) === cutover) return false;
  for (const entry of FORMER_TEAM_ENTRIES) {
    const from = path.join(folders.root, entry);
    const to = path.join(folders.formerTeam, cutover, entry);
    if (!existsSync(from) || existsSync(to)) continue;
    mkdirSync(path.dirname(to), { recursive: true });
    renameSync(from, to);
  }
  for (const dir of [folders.formerTeam, folders.files, folders.logs]) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(path.join(folders.formerTeam, MOVED), cutover);
  return true;
}

/**
 * Renames what an earlier runner wrote in the team folder to the names that
 * this runner reads: `seats/` became `agents/`, together with the
 * transcripts of its agent sessions, and `records/` became `logs/`. It runs
 * under the runner's lock, before anything reads the folder, and does
 * nothing when it runs again.
 */
export function migrateTeamFolder(folders: TeamFolders): void {
  const seats = path.join(folders.root, "seats");
  if (existsSync(seats)) {
    const projects = path.join(folders.agentHome, ".claude", "projects");
    const oldPrefix = `${projectName(seats)}-`;
    const newPrefix = `${projectName(folders.agents)}-`;
    if (existsSync(projects)) {
      for (const name of readdirSync(projects)) {
        if (!name.startsWith(oldPrefix)) continue;
        moveInto(
          path.join(projects, name),
          path.join(projects, newPrefix + name.slice(oldPrefix.length)),
        );
      }
    }
    moveInto(seats, folders.agents);
  }
  rmSync(path.join(folders.agents, "records-written.json"), { force: true });
  convertFiles(folders.agents, "shown-", "deliveries-", (text) => {
    const old = oldDeliveriesSchema.safeParse(JSON.parse(text));
    if (!old.success) return text;
    const { meeting, seen, started } = old.data;
    return `${JSON.stringify({ teamSession: meeting, delivered: seen, started })}\n`;
  });
  convertFiles(folders.agents, "timeline-", "runner-events-", (text) =>
    text.split("\n").map(runnerEventLineOf).join("\n"),
  );

  const records = path.join(folders.root, "records");
  if (!existsSync(records)) return;
  // At the start, the host writes every team session's file again from the server.
  rmSync(path.join(records, "meetings"), { recursive: true, force: true });
  const operations = path.join(records, "operations");
  convertFiles(operations, "", "", (text) => {
    const old = oldMetricsSchema.safeParse(JSON.parse(text));
    if (!old.success) return text;
    const processes = old.data.runs.map(({ members, ...run }) => ({
      ...run,
      agents: Object.fromEntries(
        Object.entries(members).map(([id, { messagesSent, ...agent }]) => [
          id,
          { ...agent, privateMessagesSent: messagesSent },
        ]),
      ),
    }));
    return `${JSON.stringify({ teamSession: old.data.session, processes }, null, 2)}\n`;
  });
  moveInto(operations, path.join(records, "metrics"));
  moveInto(records, folders.logs);
}
