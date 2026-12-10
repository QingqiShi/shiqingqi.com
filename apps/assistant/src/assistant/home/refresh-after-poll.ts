import type { HomeRun, HomeStatus, HomeView } from "./types.ts";

/** A PWA that comes back the next morning must show that morning's page. */
export const AWAY_BEFORE_REFRESH_MS = 30 * 60_000;

/**
 * The key of the refresh that a poll asks for, or null. A refresh keeps the
 * current view, because the address names it. Only the today view refreshes,
 * when a run ended, a report is new to the user, or the local day changed. The
 * report view never refreshes in a poll, because a newer report would replace
 * the one the user is reading. A return after `AWAY_BEFORE_REFRESH_MS` loads
 * `/` and chooses the view again. Each key in `done` has already refreshed
 * once, so a refresh that fails does not repeat on every poll.
 */
export function refreshAfterPoll({
  view,
  renderedDate,
  previous,
  next,
  done,
}: {
  view: HomeView;
  /** The local date of the render that the page shows. */
  renderedDate: string;
  previous: HomeRun | null;
  next: HomeStatus;
  done: ReadonlySet<string>;
}): string | null {
  if (view !== "today") return null;
  const keys = [
    next.unseenReportDate === null ? null : `report:${next.unseenReportDate}`,
    next.localDate === renderedDate ? null : `date:${next.localDate}`,
    previous !== null && previous.id !== next.run?.id
      ? `run:${previous.id}`
      : null,
  ];
  return keys.find((key) => key !== null && !done.has(key)) ?? null;
}
