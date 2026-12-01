import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { TeamFolders } from "../team-folders.ts";
import type { Received } from "./check-record.ts";
import type { Checks } from "./checks.ts";

const runSchema = z.object({
  ended: z.enum(["closed", "interrupted"]),
  members: z.record(
    z.string(),
    z.object({
      turns: z.object({ all: z.number(), hearing: z.number() }),
    }),
  ),
});

function operationsFile(folders: TeamFolders, date: string): string {
  return path.join(folders.records, "operations", `${date}.json`);
}

/** The runs in `records/operations/<date>.json`; none when the file is absent. */
export function operationsRuns(folders: TeamFolders, date: string): unknown[] {
  const file = operationsFile(folders, date);
  return existsSync(file)
    ? z
        .object({ runs: z.array(z.unknown()) })
        .parse(JSON.parse(readFileSync(file, "utf8"))).runs
    : [];
}

/**
 * Checks the entries that the canned runs added to the operations log:
 * one for each run, all interrupted but the last, each with every seat
 * that had a turn in it, its turns and the turns that only heard speech,
 * and no text of the day.
 */
export function checkOperations({
  folders,
  date,
  runsBefore,
  runs,
  checks,
}: {
  folders: TeamFolders;
  date: string;
  runsBefore: number;
  runs: readonly (readonly Received[])[];
  checks: Checks;
}): void {
  const added = z
    .array(runSchema)
    .parse(operationsRuns(folders, date).slice(runsBefore));
  const problems = added.flatMap((entry, index) => {
    const turns = runs[index] ?? [];
    const label = `run ${String(index + 1)}`;
    const wanted = index === runs.length - 1 ? "closed" : "interrupted";
    const found: string[] = [];
    if (entry.ended !== wanted) found.push(`${label} ended ${entry.ended}`);
    const seats = [...new Set(turns.map((turn) => turn.seat))].toSorted();
    const members = Object.keys(entry.members).toSorted();
    if (JSON.stringify(members) !== JSON.stringify(seats)) {
      found.push(`${label} has ${members.join(", ")}`);
    }
    for (const seat of seats) {
      const own = turns.filter((turn) => turn.seat === seat);
      const counted = {
        all: own.length,
        hearing: own.filter((turn) => turn.hearing === true).length,
      };
      if (
        JSON.stringify(entry.members[seat].turns) !== JSON.stringify(counted)
      ) {
        found.push(
          `${label} ${seat} turns ${JSON.stringify(entry.members[seat].turns)} not ${JSON.stringify(counted)}`,
        );
      }
    }
    return found;
  });
  checks.check(
    "O. each run adds its entry to the operations log: interrupted, then closed by the last, each with every seat that had a turn, its turns and those that only heard speech",
    added.length === runs.length && problems.length === 0,
    `${String(added.length)} run(s) added; ${problems.join("; ")}`,
  );
  const file = operationsFile(folders, date);
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  checks.check(
    "O. the operations log holds no text of the day",
    !/"\[/.test(text),
    file,
  );
}
