import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import type { ExpectedReturn } from "../decisions/expected-return.ts";
import { displayDate } from "./display-date.ts";
import { formatReturn } from "./format-percent.ts";

/** An expected return in words: what the stock gains, and by when. */
export function useExpectedReturnText(): (expected: ExpectedReturn) => string {
  const locale = useLocale();
  const template = t({
    en: "Expected return {pct} by {date}",
    zh: "预期回报 {pct}，{date}前",
  });
  return ({ pct, by }) =>
    template
      .replace("{pct}", formatReturn(pct))
      .replace("{date}", displayDate(by, locale, "dayYear"));
}
