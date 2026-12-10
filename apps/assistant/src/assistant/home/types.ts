import type { AgentRunProgress } from "#src/assistant/agent/agent-activity.ts";
import type { AgentTask } from "#src/assistant/db/schema.ts";
import type { AgendaItem } from "#src/assistant/report/types.ts";

/** A run that is in progress. */
export interface HomeRun {
  id: string;
  task: AgentTask;
  /** ISO 8601. */
  startedAt: string;
  progress: AgentRunProgress;
}

/** What `GET /api/home/status` sends. Its times are ISO 8601. */
export interface HomeStatus {
  serverNow: string;
  /** The newest live run; null when no run is live. */
  run: HomeRun | null;
  /** When the next organise cron is due; null when organising is off or the user has no mail account. */
  nextOrganiseAt: string | null;
  /** The local date of the user's newest report while it is unseen; else null. */
  unseenReportDate: string | null;
  /** The user's local date at `serverNow`, as `YYYY-MM-DD`. */
  localDate: string;
}

export type HomeView = "report" | "today";

export type TodayAgenda =
  | { status: "ok"; items: AgendaItem[] }
  /** The user has no iCloud account. */
  | { status: "none" }
  /** The calendar could not be read in time, because the login, the network or the server failed. */
  | { status: "error" };
