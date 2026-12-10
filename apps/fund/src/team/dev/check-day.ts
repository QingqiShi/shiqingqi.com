import type { ServerClient } from "../server-client.ts";
import type { TeamFolders } from "../team-folders.ts";
import {
  checkHearing,
  checkMessageLog,
  type Expected,
  type Received,
} from "./check-message-log.ts";
import { checkMetrics } from "./check-metrics.ts";
import { checkRunnerEvents } from "./check-runner-events.ts";
import { labelled, type Checks } from "./checks.ts";
import { nameOf, pm } from "./scripted-team.ts";

/** The checks at the end of a scripted day: its metrics, what each turn heard, its message log and its runner events. */
export async function checkDay({
  server,
  folders,
  date,
  processesBefore,
  dayProcesses,
  expected,
  checks,
}: {
  server: ServerClient;
  folders: TeamFolders;
  date: string;
  /** The runner processes in the day's metrics file before this run of the script. */
  processesBefore: number;
  dayProcesses: readonly Received[][];
  expected: readonly Expected[];
  checks: Checks;
}): Promise<void> {
  checkMetrics({
    folders,
    date,
    processesBefore,
    processes: dayProcesses,
    checks: labelled(checks, date),
  });
  for (const [index, turns] of dayProcesses.entries()) {
    checkHearing({
      received: turns,
      expected,
      checks,
      label: `14. ${date} runner process ${String(index + 1)}`,
      complete: index === dayProcesses.length - 1,
    });
  }
  await checkMessageLog({
    server,
    folders,
    date,
    pmId: pm.id,
    nameOf,
    expected,
    received: dayProcesses.flat(),
    checks: labelled(checks, date),
  });
  checkRunnerEvents({ folders, date, dayProcesses, checks });
}
