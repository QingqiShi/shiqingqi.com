import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { TeamFolders } from "../team-folders.ts";
import type { Received } from "./check-message-log.ts";
import type { Checks } from "./checks.ts";

const processSchema = z.object({
  ended: z.enum(["closed", "interrupted"]),
  agents: z.record(
    z.string(),
    z.object({
      turns: z.object({ all: z.number(), hearing: z.number() }),
    }),
  ),
});

function metricsFile(folders: TeamFolders, date: string): string {
  return path.join(folders.logs, "metrics", `${date}.json`);
}

/** The runner processes in `logs/metrics/<date>.json`; none when the file is absent. */
export function metricsProcesses(
  folders: TeamFolders,
  date: string,
): unknown[] {
  const file = metricsFile(folders, date);
  return existsSync(file)
    ? z
        .object({ processes: z.array(z.unknown()) })
        .parse(JSON.parse(readFileSync(file, "utf8"))).processes
    : [];
}

/**
 * Checks the entries that the scripted runner processes added to the
 * metrics. There must be one entry for each runner process, all interrupted
 * except the last. Each entry lists every agent that had a turn in that
 * runner process, with its turns and the turns that only heard speech. No
 * entry holds text of the day.
 */
export function checkMetrics({
  folders,
  date,
  processesBefore,
  processes,
  checks,
}: {
  folders: TeamFolders;
  date: string;
  processesBefore: number;
  processes: readonly (readonly Received[])[];
  checks: Checks;
}): void {
  const added = z
    .array(processSchema)
    .parse(metricsProcesses(folders, date).slice(processesBefore));
  const problems = added.flatMap((entry, index) => {
    const turns = processes[index] ?? [];
    const label = `runner process ${String(index + 1)}`;
    const wanted = index === processes.length - 1 ? "closed" : "interrupted";
    const found: string[] = [];
    if (entry.ended !== wanted) found.push(`${label} ended ${entry.ended}`);
    const agents = [...new Set(turns.map((turn) => turn.agent))].toSorted();
    const logged = Object.keys(entry.agents).toSorted();
    if (JSON.stringify(logged) !== JSON.stringify(agents)) {
      found.push(`${label} has ${logged.join(", ")}`);
    }
    for (const agent of agents) {
      const own = turns.filter((turn) => turn.agent === agent);
      const counted = {
        all: own.length,
        hearing: own.filter((turn) => turn.hearing === true).length,
      };
      if (
        JSON.stringify(entry.agents[agent].turns) !== JSON.stringify(counted)
      ) {
        found.push(
          `${label} ${agent} turns ${JSON.stringify(entry.agents[agent].turns)} not ${JSON.stringify(counted)}`,
        );
      }
    }
    return found;
  });
  checks.check(
    "O. each runner process adds its entry to the metrics: interrupted, except the last, which is closed; each entry has every agent that had a turn, with its turns and those that only heard speech",
    added.length === processes.length && problems.length === 0,
    `${String(added.length)} runner process(es) added; ${problems.join("; ")}`,
  );
  const file = metricsFile(folders, date);
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  checks.check(
    "O. the metrics file holds no text of the day",
    !/"\[/.test(text),
    file,
  );
}
