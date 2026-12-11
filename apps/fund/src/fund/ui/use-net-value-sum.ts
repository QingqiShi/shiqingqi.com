import { t } from "@tuja/i18n";
import { formatMoney } from "./format-money.ts";

/** The sum that gives the fund's net value, as a caption; null when there are no team expenses to take off. */
export function useNetValueSum(): (
  nav: number,
  teamExpenses: number,
) => string | null {
  const sum = t({
    en: "Account {account} − team expenses {expenses}",
    zh: "账户 {account} − 团队费用 {expenses}",
  });
  return (nav, teamExpenses) =>
    teamExpenses > 0
      ? sum
          .replace("{account}", formatMoney(nav))
          .replace("{expenses}", formatMoney(teamExpenses))
      : null;
}
