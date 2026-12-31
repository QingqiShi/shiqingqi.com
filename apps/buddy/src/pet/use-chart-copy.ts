import { t } from "@tuja/i18n";
import type { PetCopy } from "./types.ts";

/** The words of the charts of the page. */
export function useChartCopy(): Pick<PetCopy, "trend" | "merges" | "heatmap"> {
  return {
    trend: {
      peak: t({ en: "Peak {value}", zh: "峰值 {value}" }),
      average: t({ en: "7-day avg {value}", zh: "7 日均线 {value}" }),
      dayAverage: t({ en: "7-day avg {value}", zh: "7 日均 {value}" }),
    },
    merges: {
      added: t({ en: "Added", zh: "新增" }),
      deleted: t({ en: "Removed", zh: "删除" }),
      prs: t({ en: "PRs", zh: "PR" }),
      noneToday: t({ en: "No merges today", zh: "今天还没合并" }),
      today: t({ en: "{n} today", zh: "今天 {n} 个" }),
      count: t({ en: "PRs merged: {n}", zh: "合并 {n} 个 PR" }),
      none: t({ en: "No merges", zh: "没有合并" }),
    },
    heatmap: {
      less: t({ en: "Less", zh: "少" }),
      more: t({ en: "More", zh: "多" }),
      date: t({ en: "{weekday}, {month} {d}", zh: "{month} {d} 日 {weekday}" }),
      tokens: t({ en: "{n} tokens", zh: "{n} token" }),
      contributions: t({ en: "Contributions: {n}", zh: "{n} 次贡献" }),
      contributed: t({ en: "Contributed", zh: "有贡献" }),
      notStarted: t({ en: "Not started yet", zh: "还没开始用" }),
    },
  };
}
