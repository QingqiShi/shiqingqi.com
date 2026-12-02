import type { FundDb } from "#src/db/types.ts";
import { timelineEvents } from "./timeline-schema.ts";

export interface ReportedLine {
  line: number;
  at: string;
  seat?: string;
  event: string;
  fields: Record<string, unknown>;
}

/** Keeps the lines of a run's timeline that the site does not have yet. */
export async function reportTimeline(
  db: FundDb,
  meetingId: string,
  { run, lines }: { run: string; lines: readonly ReportedLine[] },
): Promise<{ kept: number }> {
  const kept = await db
    .insert(timelineEvents)
    .values(
      lines.map((line) => ({
        meetingId,
        run: new Date(run),
        line: line.line,
        at: new Date(line.at),
        seat: line.seat ?? null,
        event: line.event,
        fields: line.fields,
      })),
    )
    .onConflictDoNothing()
    .returning({ line: timelineEvents.line });
  return { kept: kept.length };
}
