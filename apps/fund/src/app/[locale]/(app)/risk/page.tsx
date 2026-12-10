import { ShieldCheckIcon } from "@phosphor-icons/react/dist/ssr/ShieldCheck";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { fundBlobStore } from "#src/fund/blobs/fund-blob-store.ts";
import { RISK_POLICY_PATH } from "#src/fund/files/check-file-path.ts";
import { TRADING_TERMS } from "#src/fund/trading-terms.ts";
import { VersionedFile } from "#src/fund/ui/versioned-file.tsx";
import { loadAgentNames } from "#src/fund/views/load-agent-names.ts";
import { loadVersionedFile } from "#src/fund/views/load-versioned-file.ts";
import { versionParam } from "#src/fund/views/version-param.ts";

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Risk", zh: "风险" }) };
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
          en: "The system denies a buy when the cash cannot pay for it, its commission and the unfilled part of every other proposed or open buy. It checks when the buy is proposed and again when the risk officer approves it.",
          zh: "现金不够支付这笔买单及其手续费（连同其他已提议或挂着的买单中尚未成交的部分）时，买单会被拒绝；提议时检查一次，风控批准时再检查一次。",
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
          en: "No order goes out without the risk officer's sign-off.",
          zh: "没有风控官签字，任何订单都不会发出。",
        })}
      >
        {t({
          en: "Risk officer signs every order",
          zh: "每笔订单都要风控签字",
        })}
      </ListRow>
    </List>
  );
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ version?: string | string[] }>;
}) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/risk");
  const version = versionParam((await searchParams).version);
  const db = getFundDb();
  const [policy, agentNames] = await Promise.all([
    loadVersionedFile(db, fundBlobStore(), RISK_POLICY_PATH, version),
    loadAgentNames(db),
  ]);
  if (policy === null && version !== undefined) notFound();

  return (
    <NavigationStack
      label={t({ en: "Risk", zh: "风险" })}
      css={pageColumn.list}
    >
      <PageHeader
        size="sm"
        title={t({ en: "Risk", zh: "风险" })}
        description={t({
          en: "The risk officer's policy and the trading terms.",
          zh: "风控官的风险政策和交易条款。",
        })}
      />
      <Section
        level={2}
        look="heading"
        title={t({ en: "Risk policy", zh: "风险政策" })}
        description={t({
          en: "Written by the risk officer, who is independent of the portfolio manager: limits such as how much one stock or one sector may take.",
          zh: "由独立于基金经理的风控官制定，例如单只股票、单个行业最多占多少。",
        })}
      >
        {policy === null ? (
          <EmptyState
            icon={<ShieldCheckIcon weight="bold" />}
            title={t({ en: "No risk policy yet", zh: "还没有风险政策" })}
            description={t({
              en: "The risk officer writes it. Every version is kept.",
              zh: "由风控官撰写。每一版都会留在这里。",
            })}
          />
        ) : (
          <VersionedFile
            file={policy}
            href={getLocalePath("/risk", locale)}
            agentNames={agentNames}
          />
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
    </NavigationStack>
  );
}
