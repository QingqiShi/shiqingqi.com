"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Anchor } from "@tuja/ui/components/anchor";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import type { IdealSource } from "../views/load-latest-ideal.ts";
import { marketToday } from "../views/market-today.ts";
import { displayDate } from "./display-date.ts";

/** Where the targets on a page come from, with a link to the session that wrote that ideal portfolio and its reasons. `template` holds `{date}`. */
export function IdealPortfolioSource({
  ideal,
  template,
}: {
  ideal: IdealSource;
  template: string;
}) {
  const locale = useLocale();
  return (
    <>
      {template.replace(
        "{date}",
        displayDate(marketToday(new Date(ideal.writtenAt)), locale, "day"),
      )}{" "}
      <Anchor
        href={getLocalePath(`/journal/${ideal.teamSessionId}`, locale)}
        newTabLabel=""
        tone="muted"
        linkComponent={TabViewLink}
      >
        {t({ en: "Why these targets", zh: "为什么这样定" })}
      </Anchor>
    </>
  );
}
