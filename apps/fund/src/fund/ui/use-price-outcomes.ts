import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import {
  scenariosNow,
  type WrittenScenarios,
} from "../decisions/scenarios-now.ts";
import type { PricePoint } from "../views/price-points.ts";
import { displayDate } from "./display-date.ts";

/** One of the prices that the manager expects of a stock. */
export interface PriceOutcome {
  key: "high" | "base" | "low";
  name: string;
  /** In the share units of the price now. */
  price: number;
  by: string;
  /** How far it is from the price now, in percent. */
  pct: number;
}

/** The manager's prices from the high one down, none when it wrote none, and the date it expects them by as the drawing names it. */
export function usePriceOutcomes(
  written: WrittenScenarios | null,
  now: PricePoint,
  today: string,
): { outcomes: PriceOutcome[]; by: string | null } {
  const locale = useLocale();
  const texts = {
    high: t({ en: "High", zh: "好" }),
    base: t({ en: "Base", zh: "基准" }),
    low: t({ en: "Low", zh: "差" }),
    latest: t({ en: "By {date} at the latest", zh: "最晚{date}" }),
    passed: t({ en: "{date}, now past", zh: "{date}，已过" }),
  };
  if (written === null) return { outcomes: [], by: null };
  const { upside, base, downside } = scenariosNow(written, now, today);
  const outcomes = (
    [
      ["high", upside],
      ["base", base],
      ["low", downside],
    ] as const
  ).map(([key, { price, by }]) => ({
    key,
    name: texts[key],
    price,
    by,
    pct: (price / now.price - 1) * 100,
  }));
  const last = outcomes.reduce(
    (latest, { by }) => (by > latest ? by : latest),
    base.by,
  );
  const template =
    last <= today
      ? texts.passed
      : outcomes.every(({ by }) => by === last)
        ? "{date}"
        : texts.latest;
  return {
    outcomes,
    by: template.replace("{date}", displayDate(last, locale, "dayYear")),
  };
}
