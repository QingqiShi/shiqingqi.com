import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { List } from "@tuja/ui/components/list";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { RISK_POLICY_PATH } from "#src/fund/files/check-file-path.ts";
import { exchangeDate } from "#src/fund/market/exchange-date.ts";
import { MAIN_RISK_LIMIT_PCT } from "#src/fund/orders/check-purchase.ts";
import { limitExposures } from "#src/fund/orders/limit-exposures.ts";
import { loadPurchaseBook } from "#src/fund/orders/load-purchase-book.ts";
import { loadPurchaseLimit } from "#src/fund/scoreboard/load-purchase-limit.ts";
import type { PurchaseLimit } from "#src/fund/scoreboard/purchase-limit.ts";
import { MARKET_TIME_ZONE } from "#src/fund/trading-terms.ts";
import { FileLinkRow } from "#src/fund/ui/file-link-row.tsx";
import { formatPercent } from "#src/fund/ui/format-percent.ts";
import { keyWords } from "#src/fund/ui/key-words.ts";
import { LimitBars, NearestLimit } from "#src/fund/ui/limit-bars.tsx";
import { LinkRow } from "#src/fund/ui/link-row.tsx";
import { loadAgentNames } from "#src/fund/views/load-agent-names.ts";
import { loadLatestFileVersion } from "#src/fund/views/load-versioned-file.ts";
import { PageStack } from "#src/shell/page-stack.tsx";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return {
    title: t({ en: "Limits and trading terms", zh: "限额与交易规则" }),
  };
}

function HowItWorks({ limit }: { limit: PurchaseLimit }) {
  return (
    <div css={stack.item}>
      <Text as="p" tone="muted">
        {t({
          en: "The limits apply only when the fund buys: a rise in price never forces a sale.",
          zh: "上限只在买入时适用：股价上涨不会逼着卖出。",
        })}
      </Text>
      <Disclosure
        look="inline"
        summary={t({ en: "How it is worked out", zh: "怎么算的" })}
      >
        <div css={stack.item}>
          <Text as="p" look="bodySmall" tone="muted">
            {t({
              en: "A full bar is the limit. Each figure is a percent of the net asset value at the latest close. The shares the fund holds count at that close, and its open buys count too, at their limit prices. The system counts both when it checks a new buy.",
              zh: "条走满就是到了上限。每个数字都是占最近收盘时净资产的百分比：已持有的股票按收盘价算，挂着的买单也算进去，按限价算。系统检查一笔新买单时，两样都会算上。",
            })}
          </Text>
          <Text as="p" look="bodySmall" tone="muted">
            {t({
              en: "The limit for one stock is half the Kelly bet on a stock that gains 100% when its case is right and loses 50% when it is wrong. The hit rate is (hits + 12) / (judged + 20). It judges each version of a case to own a stock written at 60% confidence or more, once its high price's date has passed: it is a hit when the last close on or before that date, adjusted for splits, is at or above the high price. The portfolio manager's own scores do not count. {hits} of {judged} are hits, so the rate is {rate}. The limit stays between 20% and 60%.",
              zh: "单只股票的上限，是对一只判断对了涨 100%、错了跌 50% 的股票所下凯利仓位的一半。命中率 =（命中个数 + 12）/（判定个数 + 20）。把握在 60% 以上的买入理由，每个版本在“好”价的日期过后都要判定：那天或之前最后一个收盘价（按拆股调整）不低于“好”价，就算命中。基金经理自己的评判不算。{judged} 个里命中 {hits} 个，所以命中率是 {rate}。上限保持在 20% 到 60% 之间。",
            })
              .replace(
                "{rate}",
                formatPercent(limit.hitRate * 100, { digits: 0 }),
              )
              .replace("{hits}", String(limit.hits))
              .replace("{judged}", String(limit.judged))}
          </Text>
        </div>
      </Disclosure>
    </div>
  );
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/account/limits");
  const db = getFundDb();
  const today = exchangeDate(new Date(), MARKET_TIME_ZONE);
  const [policy, agentNames, limit, book] = await Promise.all([
    loadLatestFileVersion(db, RISK_POLICY_PATH, { archivedOnly: true }),
    loadAgentNames(db),
    loadPurchaseLimit(db, { today }),
    loadPurchaseBook(db, { today }),
  ]);
  const { risks, stocks, nearest } = limitExposures(book);
  const seed = await loadTeamTextSeed(locale, {
    reason: policy?.reason,
    risks: risks.flatMap(({ name }) => (name === null ? [] : [keyWords(name)])),
  });
  const title = t({ en: "Limits and trading terms", zh: "限额与交易规则" });

  return (
    <TeamTextSeed translations={seed}>
      <PageStack label={title} css={pageColumn.settings}>
        <div css={stack.item}>
          <PageHeader title={title} />
          {nearest === null ? null : <NearestLimit exposure={nearest} />}
          {stocks.length > 0 ? null : (
            <Text as="p" tone="muted">
              {t({
                en: "The fund holds no stocks and has no open buys.",
                zh: "基金没有持股，也没有挂着的买单。",
              })}
            </Text>
          )}
        </div>
        <LimitBars
          title={t({ en: "One main risk", zh: "同一种风险" })}
          limitPct={MAIN_RISK_LIMIT_PCT}
          exposures={risks}
          nearest={nearest}
        />
        <LimitBars
          title={t({ en: "One stock", zh: "单只股票" })}
          limitPct={book.limitPct}
          exposures={stocks}
          nearest={nearest}
        />
        <HowItWorks limit={limit} />
        <List form="plain">
          <LinkRow
            path="/account/limits/terms"
            detail={t({
              en: "Holding period, limit orders, commissions",
              zh: "持有期、限价单、手续费",
            })}
          >
            {t({ en: "Your trading terms", zh: "你定的交易规则" })}
          </LinkRow>
        </List>
        {policy === null ? null : (
          <Section
            level={2}
            title={t({ en: "Former risk policy", zh: "以前的风险政策" })}
          >
            <FileLinkRow
              version={policy}
              path="/account/limits/policy"
              agentNames={agentNames}
            />
          </Section>
        )}
      </PageStack>
    </TeamTextSeed>
  );
}
