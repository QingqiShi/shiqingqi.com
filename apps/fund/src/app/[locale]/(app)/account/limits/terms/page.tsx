import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { PageHeader } from "@tuja/ui/components/page-header";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { TRADING_TERMS } from "#src/fund/trading-terms.ts";
import { PageStack } from "#src/shell/page-stack.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Your trading terms", zh: "你定的交易规则" }) };
}

function TradingTerms() {
  const days = String(TRADING_TERMS.minHoldDays);
  return (
    <List form="plain">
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
          en: "An order goes to your to-do as soon as it passes the system's checks: these terms and the purchase limits. No one signs it.",
          zh: "订单一通过系统的检查（这些规则和买入上限）就进入你的待办，不需要谁签字。",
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

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/account/limits/terms");
  const title = t({ en: "Your trading terms", zh: "你定的交易规则" });
  return (
    <PageStack label={title} css={pageColumn.settings}>
      <PageHeader title={title} />
      <TradingTerms />
    </PageStack>
  );
}
