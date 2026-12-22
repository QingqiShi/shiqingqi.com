import { t } from "@tuja/i18n";

/** Says how many orders a session placed, when it placed any. */
export function useOrdersText(): (orders: number) => string {
  const one = t({ en: "1 order", zh: "下单 1 笔" });
  const many = t({ en: "{n} orders", zh: "下单 {n} 笔" });
  return (orders) => (orders === 1 ? one : many).replace("{n}", String(orders));
}
