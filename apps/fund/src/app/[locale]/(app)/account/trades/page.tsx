import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { ShowOlderButton } from "#src/fund/ui/show-older-button.tsx";
import { TradeLogList } from "#src/fund/ui/trade-log-list.tsx";
import { loadTradeLog } from "#src/fund/views/load-trade-log.ts";
import { nextShownCount, shownCount } from "#src/fund/views/shown-count.ts";
import { PageStack } from "#src/shell/page-stack.tsx";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Trades", zh: "买卖记录" }) };
}

interface Props extends PageProps {
  searchParams: Promise<{ show?: string | string[] }>;
}

export default async function Page({ params, searchParams }: Props) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/account/trades");
  const shown = shownCount((await searchParams).show);
  const { entries, hasMore } = await loadTradeLog(getFundDb(), {
    limit: shown,
  });
  const seed = await loadTeamTextSeed(locale, entries);
  const title = t({ en: "Trades", zh: "买卖记录" });
  return (
    <TeamTextSeed translations={seed}>
      <PageStack label={title} css={pageColumn.settings}>
        <PageHeader title={title} />
        {entries.length === 0 ? (
          <Text as="p" tone="muted">
            {t({
              en: "No order, fill or dividend yet.",
              zh: "还没有订单、成交或股息。",
            })}
          </Text>
        ) : (
          <TradeLogList entries={entries} />
        )}
        {hasMore ? <ShowOlderButton show={nextShownCount(shown)} /> : null}
      </PageStack>
    </TeamTextSeed>
  );
}
