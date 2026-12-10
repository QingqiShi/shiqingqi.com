import { useLocale } from "@tuja/i18n/use-locale";
import { useSearchParams } from "next/navigation";
import {
  financeHref,
  readNetWorth,
  type NetWorthMode,
} from "../navigation/finance-href.ts";

interface NetWorthPick {
  /** The account in the content column, or null for the Household. */
  account: string | null;
  /** The Transaction in the detail column, from the account's Ledger. */
  tx?: string | null;
  /** Whether the Household opens as a page over the list of accounts. */
  household?: boolean;
}

/** The Net worth screen's state in the URL, and the links that change it. */
export type NetWorthUrl = ReturnType<typeof useNetWorthUrl>;

/**
 * The Net worth screen's state in the URL: `?account=` is the account in the
 * content column, and `&tx=` is a Transaction of its Ledger, in the detail
 * column. A reload keeps both. Call it once per screen. It gives each row its
 * link and whether the row is picked.
 */
export function useNetWorthUrl() {
  const locale = useLocale();
  const { account, tx, household, mode } = readNetWorth(useSearchParams());

  return {
    account,
    tx,
    household,
    mode,
    /** The URL of the screen with this account and Transaction selected. */
    hrefOf(pick: NetWorthPick) {
      return financeHref({ screen: "netWorth", ...pick }, locale);
    },
    /**
     * The URL of the screen in a mode, or without a mode. "Update balances"
     * covers every account, so its URL has no account.
     */
    modeHref(nextMode: NetWorthMode | null) {
      return financeHref(
        {
          screen: "netWorth",
          account: nextMode === "update" ? null : account,
          mode: nextMode,
        },
        locale,
      );
    },
  };
}
