import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { SupportedLocale } from "@tuja/i18n/types";
import type { HomeStatus, HomeView } from "./types.ts";

const VIEW_PARAMS = { report: "report", today: "today" } as const;
const OLD_TODAY_PARAM = "plan";

/** The view that `?view=` asks for, or null when it asks for none. */
export function askedHomeView(asked?: string | string[]): HomeView | null {
  if (asked === VIEW_PARAMS.report) return "report";
  if (asked === VIEW_PARAMS.today || asked === OLD_TODAY_PARAM) return "today";
  return null;
}

/**
 * Chooses what `/` shows: the view that `?view=` asks for. Without one, the
 * report view while the newest report is unseen, otherwise the today view.
 */
export function chooseHomeView(
  { unseenReportDate }: Pick<HomeStatus, "unseenReportDate">,
  asked?: string | string[],
): HomeView {
  return (
    askedHomeView(asked) ?? (unseenReportDate === null ? "today" : "report")
  );
}

/** The address of one view of the home page. Every render of that address shows the same view. */
export function homeViewHref(view: HomeView, locale: SupportedLocale) {
  return `${getLocalePath("/", locale)}?view=${VIEW_PARAMS[view]}`;
}
