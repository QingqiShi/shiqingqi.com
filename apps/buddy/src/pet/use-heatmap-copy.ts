import { t } from "@tuja/i18n";
import type { PetCopy } from "./types.ts";

export function useHeatmapCopy(): PetCopy["heatmap"] {
  return {
    less: t({ en: "Less", zh: "少" }),
    more: t({ en: "More", zh: "多" }),
    date: t({ en: "{weekday}, {month} {d}", zh: "{month} {d} 日 {weekday}" }),
    tokens: t({ en: "{n} tokens", zh: "{n} token" }),
    contributions: t({ en: "Contributions: {n}", zh: "{n} 次贡献" }),
    contributed: t({ en: "Contributed", zh: "有贡献" }),
    notStarted: t({ en: "Not started yet", zh: "还没开始用" }),
  };
}
