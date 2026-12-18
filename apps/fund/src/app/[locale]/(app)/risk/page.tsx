import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { Stat, StatGroup } from "@tuja/ui/components/stat";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { RISK_POLICY_PATH } from "#src/fund/files/check-file-path.ts";
import { exchangeDate } from "#src/fund/market/exchange-date.ts";
import { MAIN_RISK_LIMIT_PCT } from "#src/fund/orders/check-purchase.ts";
import { loadPurchaseBook } from "#src/fund/orders/load-purchase-book.ts";
import {
  mainRiskExposures,
  type MainRiskExposure,
} from "#src/fund/orders/main-risk-exposures.ts";
import { loadPurchaseLimit } from "#src/fund/scoreboard/load-purchase-limit.ts";
import type { PurchaseLimit } from "#src/fund/scoreboard/purchase-limit.ts";
import { MARKET_TIME_ZONE, TRADING_TERMS } from "#src/fund/trading-terms.ts";
import { FileLinkRow } from "#src/fund/ui/file-link-row.tsx";
import { formatMoney } from "#src/fund/ui/format-money.ts";
import { formatPercent } from "#src/fund/ui/format-percent.ts";
import { keyWords } from "#src/fund/ui/key-words.ts";
import { loadAgentNames } from "#src/fund/views/load-agent-names.ts";
import { loadLatestFileVersion } from "#src/fund/views/load-versioned-file.ts";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";
import { TeamText } from "#src/translation/team-text.tsx";

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Limits", zh: "限额" }) };
}

function TradingTerms() {
  const days = String(TRADING_TERMS.minHoldDays);
  return (
    <List>
      <ListRow
        wrap
        detail={t({
          en: "Each lot can be sold only {n} calendar days after the day it was bought.",
          zh: "每批股票从买入那天起满 {n} 个自然日后才能卖出。",
        }).replace("{n}", days)}
      >
        {t({ en: "Hold each lot {n} days", zh: "每批至少持有 {n} 天" }).replace(
          "{n}",
          days,
        )}
      </ListRow>
      <ListRow
        wrap
        detail={t({
          en: "Every order names the highest price to pay or the lowest to accept.",
          zh: "每笔订单都写明最高买价或最低卖价。",
        })}
      >
        {t({ en: "Limit orders only", zh: "只用限价单" })}
      </ListRow>
      <ListRow
        wrap
        detail={t({
          en: "You place the orders with your broker and enter what filled.",
          zh: "由你在券商处下单，并录入成交结果。",
        })}
      >
        {t({
          en: "You place the orders and enter the fills",
          zh: "下单和成交录入由你来做",
        })}
      </ListRow>
      <ListRow
        wrap
        detail={t({
          en: "The fund never sells more shares than it holds and is allowed to sell.",
          zh: "卖出的股数不能超过持有且已满持有期的股数。",
        })}
      >
        {t({ en: "Long only", zh: "只做多" })}
      </ListRow>
      <ListRow
        wrap
        detail={t({
          en: "The system denies a buy when the cash cannot pay for it, its commission and the unfilled part of every other open buy. It checks when the portfolio manager places the buy.",
          zh: "现金不够支付这笔买单及其手续费（连同其他挂着的买单中尚未成交的部分）时，买单会被拒绝。基金经理下单时检查。",
        })}
      >
        {t({ en: "No leverage", zh: "不加杠杆" })}
      </ListRow>
      <ListRow
        wrap
        detail={t({
          en: "The commission is {perShare} a share, at least {minimum} an order and at most {maximum} of the trade's value. It is there to discourage frequent trading.",
          zh: "每股 {perShare}，每单最低 {minimum}，最高为成交额的 {maximum}。用来抑制频繁交易。",
        })
          .replace(
            "{perShare}",
            `$${String(TRADING_TERMS.commissionPerShareUsd)}`,
          )
          .replace(
            "{minimum}",
            `$${String(TRADING_TERMS.commissionMinimumUsd)}`,
          )
          .replace(
            "{maximum}",
            `${String(Math.round(TRADING_TERMS.commissionMaximumShare * 100))}%`,
          )}
      >
        {t({ en: "Trading fees", zh: "交易手续费" })}
      </ListRow>
      <ListRow
        wrap
        detail={t({
          en: "When you record a dividend, it enters the book after {rate} US withholding tax.",
          zh: "股息在你录入时入账，入账金额已扣除 {rate} 的美国预扣税。",
        }).replace(
          "{rate}",
          `${String(Math.round(TRADING_TERMS.dividendWithholdingTax * 100))}%`,
        )}
      >
        {t({
          en: "Dividends after withholding tax",
          zh: "股息按税后入账",
        })}
      </ListRow>
      <ListRow
        wrap
        detail={t({
          en: "The system never records a result you did not enter. An order stays open until it fills, its last day passes or the portfolio manager cancels it; a partial fill leaves the rest open.",
          zh: "系统不会替你记录你没有录入的结果。订单一直挂着，直到成交、过了最后一天或被基金经理撤单；部分成交后，其余部分继续挂着。",
        })}
      >
        {t({
          en: "An order with no fill recorded has not filled",
          zh: "没有录入成交的订单就是没有成交",
        })}
      </ListRow>
      <ListRow wrap>{t({ en: "Whole shares only", zh: "只买整数股" })}</ListRow>
      <ListRow
        wrap
        detail={t({
          en: "An order goes to the trading desk as soon as it passes the system's checks: these terms and the limits above. No one signs it.",
          zh: "订单一通过系统的检查（这些条款和上面的限额）就送到交易台，不需要谁签字。",
        })}
      >
        {t({
          en: "Orders go out once the checks pass",
          zh: "通过检查就下单",
        })}
      </ListRow>
    </List>
  );
}

function LimitStats({ limit }: { limit: PurchaseLimit }) {
  const rate = formatPercent(limit.hitRate * 100, { digits: 0 });
  return (
    <div css={stack.item}>
      <StatGroup>
        <Stat
          label={t({ en: "One stock, at purchase", zh: "单只股票（买入时）" })}
          value={formatPercent(limit.limitPct, { digits: 0 })}
          detail={t({
            en: "Half the Kelly bet at a {rate} hit rate",
            zh: "按 {rate} 的命中率取凯利仓位的一半",
          }).replace("{rate}", rate)}
        />
        <Stat
          label={t({ en: "One main risk", zh: "同一主要风险" })}
          value={formatPercent(MAIN_RISK_LIMIT_PCT, { digits: 0 })}
          detail={t({
            en: "All the stocks whose cases name it",
            zh: "论点里写了它的所有股票合计",
          })}
        />
      </StatGroup>
      <Disclosure summary={t({ en: "How it is worked out", zh: "怎么算的" })}>
        <Text as="p" look="bodySmall">
          {t({
            en: "The limit for one stock is half the Kelly bet on a stock that gains 100% when its case is right and loses 50% when it is wrong. The hit rate is (hits + 12) / (judged + 20). It judges each version of a case to own a stock written at 60% confidence or more, once its base date has passed: it is a hit when the last close on or before that date, adjusted for splits, is at or above the base price. The portfolio manager's own scores do not count. {hits} of {judged} are hits, so the rate is {rate}. The limit stays between 20% and 60%.",
            zh: "单只股票的上限，是对一只论点对了涨 100%、错了跌 50% 的股票所下凯利仓位的一半。命中率 =（命中个数 + 12）/（判定个数 + 20）。把握在 60% 以上的买入论点，每个版本在基准日期过后都要判定：基准日期当天或之前最后一个收盘价（按拆股调整）不低于基准价，就算命中。基金经理自己的评判不算。{judged} 个里命中 {hits} 个，所以命中率是 {rate}。上限保持在 20% 到 60% 之间。",
          })
            .replace("{rate}", rate)
            .replace("{hits}", String(limit.hits))
            .replace("{judged}", String(limit.judged))}
        </Text>
      </Disclosure>
    </div>
  );
}

function ExposureRow({ exposure }: { exposure: MainRiskExposure }) {
  const over =
    exposure.mainRisk !== null &&
    exposure.pct !== null &&
    exposure.pct > MAIN_RISK_LIMIT_PCT;
  return (
    <ListRow
      wrap
      detail={`${exposure.symbols.join(", ")} · ${formatMoney(exposure.value)}`}
      value={exposure.pct === null ? "—" : formatPercent(exposure.pct)}
      valueDetail={
        over
          ? t({
              en: "Above the limit: no buys",
              zh: "超过上限：不能再买",
            })
          : undefined
      }
    >
      {exposure.mainRisk === null ? (
        t({ en: "No main risk named", zh: "没有写明主要风险" })
      ) : (
        <TeamText>{keyWords(exposure.mainRisk)}</TeamText>
      )}
    </ListRow>
  );
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/risk");
  const db = getFundDb();
  const today = exchangeDate(new Date(), MARKET_TIME_ZONE);
  const [policy, agentNames, limit, book] = await Promise.all([
    loadLatestFileVersion(db, RISK_POLICY_PATH, { archivedOnly: true }),
    loadAgentNames(db),
    loadPurchaseLimit(db, { today }),
    loadPurchaseBook(db, { today }),
  ]);
  const exposures = mainRiskExposures(book);
  const seed = await loadTeamTextSeed(locale, {
    reason: policy?.reason,
    risks: exposures.flatMap((exposure) =>
      exposure.mainRisk === null ? [] : [keyWords(exposure.mainRisk)],
    ),
  });

  return (
    <TeamTextSeed translations={seed}>
      <NavigationStack
        label={t({ en: "Limits", zh: "限额" })}
        back={{
          href: getLocalePath("/", locale),
          label: t({ en: "Desk", zh: "交易台" }),
        }}
        css={pageColumn.list}
      >
        <PageHeader
          size="sm"
          title={t({ en: "Limits", zh: "限额" })}
          description={t({
            en: "What the system checks before an order goes to the trading desk. The limits apply only when the fund buys, so a rise in price never forces a sale.",
            zh: "订单送到交易台之前，系统检查的内容。限额只在买入时适用，所以股价上涨不会逼着卖出。",
          })}
        />
        <Section
          level={2}
          look="heading"
          title={t({ en: "Position limits", zh: "仓位上限" })}
          description={t({
            en: "Each limit is a percent of the net asset value at the latest close. For a buy, the system counts the shares the fund holds and its open buys too.",
            zh: "每个上限都是最近收盘时净资产的百分比。检查一笔买单时，系统把已持有的股票和挂着的买单也算进去。",
          })}
        >
          <LimitStats limit={limit} />
        </Section>
        <Section
          level={2}
          look="heading"
          title={t({ en: "Exposure by main risk", zh: "按主要风险的敞口" })}
          description={
            exposures.length === 0
              ? t({
                  en: "The fund holds no stocks and has no open buys.",
                  zh: "基金没有持股，也没有挂着的买单。",
                })
              : t({
                  en: "Holdings at the latest close and open buys at their limit prices, grouped by the main risk in each stock's current case.",
                  zh: "持股按最近收盘价、挂着的买单按限价计，按每只股票当前论点里的主要风险分组。",
                })
          }
        >
          {exposures.length === 0 ? null : (
            <List>
              {exposures.map((exposure) => (
                <ExposureRow
                  key={exposure.mainRisk ?? ""}
                  exposure={exposure}
                />
              ))}
            </List>
          )}
        </Section>
        <Section
          level={2}
          look="heading"
          title={t({ en: "Trading terms", zh: "交易条款" })}
          description={t({
            en: "Your trading terms. The system enforces them and denies any order that breaks one; no one on the team can change them.",
            zh: "你定的交易条款。系统强制执行，违反规则的订单会被拒绝；团队里任何人都改不了。",
          })}
        >
          <TradingTerms />
        </Section>
        {policy === null ? null : (
          <Section
            level={2}
            look="heading"
            title={t({ en: "Former risk policy", zh: "以前的风险政策" })}
            description={t({
              en: "The former team's risk officer wrote it. The limits above replace it.",
              zh: "前团队的风控官写的。上面的限额取代了它。",
            })}
          >
            <FileLinkRow
              version={policy}
              href={getLocalePath("/risk/policy", locale)}
              agentNames={agentNames}
            />
          </Section>
        )}
      </NavigationStack>
    </TeamTextSeed>
  );
}
