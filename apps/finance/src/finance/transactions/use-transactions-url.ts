import { useLocale } from "@tuja/i18n/use-locale";
import { useSearchParams } from "next/navigation";
import { financeHref, readNewTransaction } from "../navigation/finance-href.ts";
import { useFinanceNavigator } from "../navigation/finance-navigator.ts";
import {
  transactionFilters,
  type TransactionFilters,
} from "./transaction-filters.ts";

function paramsNow() {
  return new URLSearchParams(window.location.search);
}

/** The filters in the URL right now. Next's search params lag one render behind. */
function filtersNow() {
  return transactionFilters.parse(paramsNow());
}

/**
 * The Transactions screen's state in the URL: the filters, and `?id=` for
 * the selected Transaction. The screen also counts as open when a new
 * Transaction (`?new=<kind>`) is open. Selecting a Transaction needs no
 * request to the server, so it works offline.
 */
export function useTransactionsUrl() {
  const searchParams = useSearchParams();
  const locale = useLocale();
  const navigator = useFinanceNavigator();

  const filters = transactionFilters.parse(searchParams);
  const selectedId = searchParams.get("id");
  const isOpen =
    selectedId !== null || readNewTransaction(searchParams) !== null;
  const openOrReplace = isOpen ? navigator.replace : navigator.open;

  return {
    filters,
    selectedId,
    isOpen,

    /** Changes the filters. What is open stays open, so an edit in it is kept. */
    setFilters(next: TransactionFilters) {
      const params = paramsNow();
      navigator.replace({
        screen: "transactions",
        filters: next,
        id: params.get("id"),
        newTransaction: readNewTransaction(params),
      });
    },

    /** Selects a Transaction. When a pane is already open, it changes in place, so Back still closes it. */
    open(id: string) {
      openOrReplace({ screen: "transactions", filters: filtersNow(), id });
    },

    /** The URL with the Transaction `id` open, for its row. */
    hrefOf(id: string) {
      return financeHref({ screen: "transactions", filters, id }, locale);
    },

    /** The URL with nothing open, for a link back to the list. */
    hrefWithout() {
      return financeHref({ screen: "transactions", filters }, locale);
    },

    close() {
      navigator.close({ screen: "transactions", filters: filtersNow() });
    },
  };
}
