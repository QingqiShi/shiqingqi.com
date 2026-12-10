import {
  dueReportDate,
  LAST_TRY_HOUR,
  localClock,
} from "#src/assistant/report/due-report-date.ts";

/**
 * Whether today's report is late, with the local hour of the next try. The
 * result is null when the report is not due yet, is already there or is being
 * written, and when the user has no mail account or no report yet. `nextTryHour`
 * is null after the last try of the day. The cron tries at the start of each hour.
 */
export function lateReport({
  now,
  timeZone,
  reportHour,
  newestReportDate,
  reportRunning,
  hasMailAccount,
}: {
  now: Date;
  timeZone: string;
  reportHour: number;
  newestReportDate: string | null;
  reportRunning: boolean;
  hasMailAccount: boolean;
}): { nextTryHour: number | null } | null {
  if (reportRunning || !hasMailAccount || newestReportDate === null)
    return null;
  const due = dueReportDate({
    now,
    timeZone,
    reportHour,
    latestReportDate: newestReportDate,
  });
  if (due === null) return null;
  const nextHour = localClock(now, timeZone).hour + 1;
  return { nextTryHour: nextHour <= LAST_TRY_HOUR ? nextHour : null };
}
