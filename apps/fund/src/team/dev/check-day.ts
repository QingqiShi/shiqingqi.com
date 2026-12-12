import type { ServerClient } from "../server-client.ts";
import type { TeamFolders } from "../team-folders.ts";
import {
  checkMessageLog,
  type Expected,
  type Received,
} from "./check-message-log.ts";
import { checkMetrics } from "./check-metrics.ts";
import { checkRunnerEvents } from "./check-runner-events.ts";
import { labelled, type Checks } from "./checks.ts";

/** The checks at the end of a scripted day: its metrics, its message log and its runner events. */
export async function checkDay({
  server,
  folders,
  date,
  pmId,
  nameOf,
  processesBefore,
  dayProcesses,
  expected,
  checks,
}: {
  server: ServerClient;
  folders: TeamFolders;
  date: string;
  pmId: string;
  nameOf: (agentId: string) => string;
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
  await checkMessageLog({
    server,
    folders,
    date,
    pmId,
    nameOf,
    expected,
    received: dayProcesses.flat(),
    checks: labelled(checks, date),
  });
  checkRunnerEvents({ folders, date, dayProcesses, checks });
}
