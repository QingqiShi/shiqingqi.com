import {
  existsSync,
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

/** The folder name Claude Code gives the transcripts of an agent process that works in `dir`. */
function projectName(dir: string): string {
  return dir.replaceAll(/[^a-zA-Z0-9]/g, "-");
}

/**
 * Moves `from` to `to`, never copying, because the sandbox names only the
 * new path. When both exist, what `to` lacks is moved into it, folder by
 * folder, and `from` goes once it is empty.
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
    // Something of the same name was in both: the newer one in `to` stays.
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

/** A line of an earlier runner's `seats/timeline-<key>.jsonl` as a line of `runner-events-<key>.jsonl`. */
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

/** Gives each file of `dir` whose name starts with `from` a name that starts with `to`, and the content `convert` makes of it. */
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
 * Moves what an earlier runner wrote in the team folder to the names this
 * one reads: `seats/` became `agents/`, with the transcripts of each agent
 * process, and `records/` became `logs/`. It runs under the runner's lock,
 * before anything reads the folder, and does nothing the second time.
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
  // The host writes every session's file again from the server at the start.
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
