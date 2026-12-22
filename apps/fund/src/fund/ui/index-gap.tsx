"use client";

import { t } from "@tuja/i18n";
import { Text } from "@tuja/ui/components/text";
import { formatPoints, formatReturn } from "./format-percent.ts";
import { shownGap } from "./shown-gap.ts";
import { useFundNow, type FundNowFigures } from "./use-fund-now.ts";

/** The two returns that the fund's line and the index's end at. */
export function ReturnsLine({ fund }: { fund: FundNowFigures }) {
  const { returnPct, benchmarkPct } = useFundNow(fund);
  const fundText = t({ en: "Fund {pct}", zh: "基金 {pct}" });
  const indexText = t({ en: "S&P 500 {pct}", zh: "标普 500 {pct}" });
  const and = t({ en: ", ", zh: "，" });
  return [[fundText, returnPct] as const, [indexText, benchmarkPct] as const]
    .flatMap(([text, pct]) =>
      pct === null ? [] : [text.replace("{pct}", formatReturn(pct))],
    )
    .join(and);
}

/** How far the fund's return is from the S&P 500's. */
export function IndexGap({ fund }: { fund: FundNowFigures }) {
  const { returnPct, benchmarkPct } = useFundNow(fund);
  const gap = shownGap(returnPct, benchmarkPct);
  const texts = {
    ahead: t({ en: "{gap} points ahead", zh: "多 {gap} 个百分点" }),
    behind: t({ en: "{gap} points behind", zh: "少 {gap} 个百分点" }),
    level: t({ en: "Level with it", zh: "与之持平" }),
  };
  if (gap === null) return null;
  return (
    <Text as="span" look="bodySmall" tone="muted" numeric>
      {texts[gap === 0 ? "level" : gap > 0 ? "ahead" : "behind"].replace(
        "{gap}",
        formatPoints(Math.abs(gap)),
      )}
    </Text>
  );
}
