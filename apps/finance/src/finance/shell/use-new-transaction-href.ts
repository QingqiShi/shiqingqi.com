import { useLocale } from "@tuja/i18n/use-locale";
import { useTabViewOpening } from "@tuja/ui/components/tab-view";
import { usePathname, useSearchParams } from "next/navigation";
import { financeHref } from "../navigation/finance-href.ts";

/**
 * The href that opens a blank expense (`?new=expense`) in a sheet over the
 * current screen. It keeps the screen's query, such as the selected account.
 * While another screen is still opening, it uses that screen's path with no
 * query.
 */
export function useNewTransactionHref() {
  const locale = useLocale();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const opening = useTabViewOpening();
  return financeHref(
    { screen: "current", newTransaction: { kind: "expense" } },
    locale,
    opening === null
      ? { pathname, search: searchParams.toString() }
      : { pathname: opening, search: "" },
  );
}
