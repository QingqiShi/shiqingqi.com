import { t } from "@tuja/i18n";

/** Why the S&P 500 has no line, for client components; `FundHeadline`, a server component, says it itself. The reason is that a deposit was recorded without the index's price at that moment (`shadowAccount`). */
export function useNotComparableText(): string {
  return t({
    en: "The S&P 500 cannot be compared: a deposit was recorded without the index's price at that moment.",
    zh: "无法与标普 500 对比：有一笔入金没有记下当时的指数价格。",
  });
}
