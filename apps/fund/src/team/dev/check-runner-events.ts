import { existsSync, readFileSync } from "node:fs";
import { runnerEventsFile, runnerEventLineSchema } from "../runner-events.ts";
import type { TeamFolders } from "../team-folders.ts";
import { overlap, turnsOf, type Received } from "./check-message-log.ts";
import type { Checks } from "./checks.ts";

/** The fields a runner event line may have: ids, names, numbers, never text. */
const RUNNER_EVENT_FIELDS = new Set([
  "t",
  "agent",
  "event",
  "teamSession",
  "resumed",
  "ended",
  "cut",
  "failed",
  "turn",
  "name",
  "position",
  "kind",
  "to",
  "positions",
  "given",
  "delivered",
  "action",
  "order",
  "tokens",
  "window",
  "compactAt",
  "compactions",
]);

/** Checks the runner events of a day: they hold no text, no agent has two turns at once, and the day closes after every turn. */
export function checkRunnerEvents({
  folders,
  date,
  dayProcesses,
  checks,
}: {
  folders: TeamFolders;
  date: string;
  dayProcesses: readonly Received[][];
  checks: Checks;
}): void {
  const file = runnerEventsFile(folders, date);
  const lines = existsSync(file)
    ? readFileSync(file, "utf8")
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => runnerEventLineSchema.parse(JSON.parse(line)))
    : [];
  const texts = lines.flatMap((line) =>
    Object.entries(line).flatMap(([key, value]) => {
      if (!RUNNER_EVENT_FIELDS.has(key)) return [`field ${key}`];
      const strings = Array.isArray(value)
        ? value.filter((part) => typeof part === "string")
        : typeof value === "string"
          ? [value]
          : [];
      return strings
        .filter((part) => /[\s[]/.test(part) || part.length > 64)
        .map((part) => `${key}: ${part}`);
    }),
  );
  checks.check(
    `14. ${date} the runner events hold no text, only ids, names and numbers`,
    lines.length > 0 && texts.length === 0,
    texts.slice(0, 5).join("; "),
  );
  const open = new Set<string>();
  const twice: string[] = [];
  for (const line of lines) {
    if (line.agent === undefined) continue;
    if (line.event === "turn_start") {
      if (open.has(line.agent)) twice.push(`${line.agent} at ${line.t}`);
      open.add(line.agent);
    } else if (line.event === "turn_end") {
      open.delete(line.agent);
    }
  }
  const all = dayProcesses.flat();
  const turnStarts = lines.filter((line) => line.event === "turn_start");
  checks.check(
    `6. ${date} the runner events never show two turns of one agent at once, and hold every turn`,
    twice.length === 0 && turnStarts.length === all.length,
    `${twice.join("; ")} | ${String(turnStarts.length)} turn starts, ${String(all.length)} turns`,
  );
  const close = lines.findLastIndex(
    (line) => line.event === "day_close" && line.ended === "closed",
  );
  const lastEnd = lines.findLastIndex((line) => line.event === "turn_end");
  checks.check(
    `12. ${date} the day closes only when quiet: after every turn has ended`,
    close >= 0 && close > lastEnd && open.size === 0,
  );
  const agentsOverlap = [...new Set(all.map((turn) => turn.agent))].filter(
    (agent) => {
      const own = turnsOf(all, agent).toSorted((a, b) => a.start - b.start);
      return own.some((turn, i) => i > 0 && overlap(own[i - 1], turn));
    },
  );
  checks.check(
    `6. ${date} no agent ever has two turns at once`,
    agentsOverlap.length === 0,
    agentsOverlap.join(" "),
  );
}
