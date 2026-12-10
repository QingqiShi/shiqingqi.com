import type { FundDb } from "#src/db/types.ts";
import { runnerEvents } from "./runner-events-schema.ts";

export interface ReportedLine {
  line: number;
  at: string;
  agent?: string;
  event: string;
  fields: Record<string, unknown>;
}

/** Keeps the runner events of a runner process that the site does not have yet. */
export async function reportRunnerEvents(
  db: FundDb,
  teamSessionId: string,
  {
    processStartedAt,
    lines,
  }: { processStartedAt: string; lines: readonly ReportedLine[] },
): Promise<{ kept: number }> {
  const kept = await db
    .insert(runnerEvents)
    .values(
      lines.map((line) => ({
        teamSessionId,
        processStartedAt: new Date(processStartedAt),
        line: line.line,
        at: new Date(line.at),
        agent: line.agent ?? null,
        event: line.event,
        fields: line.fields,
      })),
    )
    .onConflictDoNothing()
    .returning({ line: runnerEvents.line });
  return { kept: kept.length };
}
