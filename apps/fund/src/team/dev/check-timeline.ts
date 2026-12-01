import { existsSync, readFileSync } from "node:fs";
import type { TeamFolders } from "../team-folders.ts";
import { timelineFile, timelineLineSchema } from "../timeline.ts";
import { overlap, turnsOf, type Received } from "./check-record.ts";
import type { Checks } from "./checks.ts";

/** The fields a timeline line may have: ids, names, numbers, never text. */
const TIMELINE_FIELDS = new Set([
  "t",
  "seat",
  "event",
  "meeting",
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
  "shown",
  "action",
  "order",
]);

/** The timeline of a day: no text, never two turns of one seat at once, and the close after every turn. */
export function checkTimeline({
  folders,
  date,
  dayRuns,
  checks,
}: {
  folders: TeamFolders;
  date: string;
  dayRuns: readonly Received[][];
  checks: Checks;
}): void {
  const file = timelineFile(folders, date);
  const lines = existsSync(file)
    ? readFileSync(file, "utf8")
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => timelineLineSchema.parse(JSON.parse(line)))
    : [];
  const texts = lines.flatMap((line) =>
    Object.entries(line).flatMap(([key, value]) => {
      if (!TIMELINE_FIELDS.has(key)) return [`field ${key}`];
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
    `14. ${date} the timeline holds no text, only ids, names and numbers`,
    lines.length > 0 && texts.length === 0,
    texts.slice(0, 5).join("; "),
  );
  const open = new Set<string>();
  const twice: string[] = [];
  for (const line of lines) {
    if (line.seat === undefined) continue;
    if (line.event === "turn_start") {
      if (open.has(line.seat)) twice.push(`${line.seat} at ${line.t}`);
      open.add(line.seat);
    } else if (line.event === "turn_end") {
      open.delete(line.seat);
    }
  }
  const all = dayRuns.flat();
  const turnStarts = lines.filter((line) => line.event === "turn_start");
  checks.check(
    `6. ${date} the timeline never has two turns of one seat at once, and holds every turn`,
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
  const seatsOverlap = [...new Set(all.map((turn) => turn.seat))].filter(
    (seat) => {
      const own = turnsOf(all, seat).toSorted((a, b) => a.start - b.start);
      return own.some((turn, i) => i > 0 && overlap(own[i - 1], turn));
    },
  );
  checks.check(
    `6. ${date} no seat ever has two turns at once`,
    seatsOverlap.length === 0,
    seatsOverlap.join(" "),
  );
}
