import { DatabaseIcon } from "@phosphor-icons/react/dist/ssr/Database";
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
import { RISK_POLICY_PATH } from "#src/fund/files/check-file-path.ts";
import { GUARDRAILS } from "#src/fund/guardrails.ts";
import { CorrectionList } from "#src/fund/ui/correction-list.tsx";
import { VersionedFile } from "#src/fund/ui/versioned-file.tsx";
import { loadCorrections } from "#src/fund/views/load-corrections.ts";
import { loadSeatNames } from "#src/fund/views/load-seat-names.ts";
import { loadVersionedFile } from "#src/fund/views/load-versioned-file.ts";
import { versionParam } from "#src/fund/views/version-param.ts";

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Risk", zh: "风险" }) };
}

function HardRules() {
  const days = String(GUARDRAILS.minHoldDays);
  const capital = `£${GUARDRAILS.startingCapitalGbp.toLocaleString("en-GB")}`;
  return (
    <List>
      <ListRow
        wrap
        detail={t({
          en: "Converted to USD once, on the day the fund starts, at that day's rate. After that the fund has only USD.",
          zh: "在基金开始的那一天按当天汇率一次性换成美元，之后只有美元。",
        })}
      >
        {t({
          en: "Starting capital: {amount}",
          zh: "起始资金：{amount}",
        }).replace("{amount}", capital)}
      </ListRow>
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
          en: "The team decides before the open; you place the orders and enter what filled.",
          zh: "团队在开盘前做决定；由你下单，并录入成交结果。",
        })}
      >
        {t({
          en: "Decide before the open, fill by hand",
          zh: "开盘前决定，成交手动录入",
        })}
      </ListRow>
      <ListRow
        wrap
        detail={t({
          en: "The fund never sells more shares than it holds and may sell.",
          zh: "卖出的股数不能超过持有且已满持有期的股数。",
        })}
      >
        {t({ en: "Long only", zh: "只做多" })}
      </ListRow>
      <ListRow
        wrap
        detail={t({
          en: "A buy that the cash cannot pay for, commission included, with every other buy proposed or working, is refused.",
          zh: "现金不够支付这笔买单及其手续费（连同其他已提议或挂着的买单）时，买单会被拒绝。",
        })}
      >
        {t({ en: "No leverage", zh: "不加杠杆" })}
      </ListRow>
      <ListRow
        wrap
        detail={t({
          en: "{perShare} a share, at least {minimum} an order, at most {maximum} of the trade's value. They are there to hold back frequent trading.",
          zh: "每股 {perShare}，每单最低 {minimum}，最高为成交额的 {maximum}。用来抑制频繁交易。",
        })
          .replace("{perShare}", `$${String(GUARDRAILS.commissionPerShareUsd)}`)
          .replace("{minimum}", `$${String(GUARDRAILS.commissionMinimumUsd)}`)
          .replace(
            "{maximum}",
            `${String(Math.round(GUARDRAILS.commissionMaximumShare * 100))}%`,
          )}
      >
        {t({ en: "Trading fees", zh: "交易手续费" })}
      </ListRow>
      <ListRow
        wrap
        detail={t({
          en: "A dividend enters the book after {rate} US withholding tax, when you record it.",
          zh: "股息在你录入时入账，入账金额已扣除 {rate} 的美国预扣税。",
        }).replace(
          "{rate}",
          `${String(Math.round(GUARDRAILS.dividendWithholdingTax * 100))}%`,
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
          en: "The next meeting still runs, and the portfolio manager decides whether to keep the order or cancel it.",
          zh: "下次会议照常开，由基金经理决定继续挂单还是撤单。",
        })}
      >
        {t({
          en: "An order with no recorded result counts as not filled",
          zh: "没有录入结果的订单按未成交处理",
        })}
      </ListRow>
      <ListRow wrap>{t({ en: "Whole shares only", zh: "只买整数股" })}</ListRow>
      <ListRow
        wrap
        detail={t({
          en: "Before a buy, an analyst who does not cover the company must argue against it.",
          zh: "买入之前，必须有一位不负责这家公司的分析师唱反调。",
        })}
      >
        {t({ en: "A case against every buy", zh: "每笔买入都要有反方意见" })}
      </ListRow>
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
  const [policy, corrections, seatNames] = await Promise.all([
    loadVersionedFile(db, RISK_POLICY_PATH, version),
    loadCorrections(db),
    loadSeatNames(db),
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
          en: "The risk officer's policy, the platform's fixed rules, and the team's corrections of market data.",
          zh: "风控官的风险政策、平台的固定规则，以及团队对市场数据的更正。",
        })}
      />
      <Section
        level={2}
        look="heading"
        title={t({ en: "Risk policy", zh: "风险政策" })}
        description={t({
          en: "Written by the risk officer, who is independent of the portfolio manager: limits such as how much one stock or one sector may take. It is checked at every meeting.",
          zh: "由独立于基金经理的风控官制定，例如单只股票、单个行业最多占多少。每次开会都会检验。",
        })}
      >
        {policy === null ? (
          <EmptyState
            icon={<ShieldCheckIcon weight="bold" />}
            title={t({ en: "No risk policy yet", zh: "还没有风险政策" })}
            description={t({
              en: "The risk officer writes it at the first meeting. Every later version is kept.",
              zh: "风控官会在第一次会议时写下它。之后的每一版都会留在这里。",
            })}
          />
        ) : (
          <VersionedFile
            file={policy}
            href={getLocalePath("/risk", locale)}
            seatNames={seatNames}
          />
        )}
      </Section>
      <Section
        level={2}
        look="heading"
        title={t({ en: "Fixed rules", zh: "固定规则" })}
        description={t({
          en: "Your rules. The platform enforces them and refuses any order that breaks one; no one on the team can change them.",
          zh: "你定的规则。平台强制执行，违反规则的订单会被拒绝；团队里任何人都改不了。",
        })}
      >
        <HardRules />
      </Section>
      <Section
        level={2}
        look="heading"
        title={t({ en: "Data corrections", zh: "数据更正" })}
        description={t({
          en: "Market data is kept exactly as the source gave it. When the team finds a value wrong, it records a correction with its basis, and every page and valuation uses the corrected value. You can revoke one.",
          zh: "市场数据按数据源给的原样保存。团队发现某个值有误时，会另存一条更正并写明依据，所有页面和估值都按更正值计算。你可以撤销更正。",
        })}
      >
        {corrections.length === 0 ? (
          <EmptyState
            icon={<DatabaseIcon weight="bold" />}
            title={t({ en: "No corrections", zh: "没有更正" })}
            description={t({
              en: "The team has found nothing wrong in the market data so far.",
              zh: "到目前为止，团队没有发现市场数据有误。",
            })}
          />
        ) : (
          <CorrectionList items={corrections} seatNames={seatNames} revocable />
        )}
      </Section>
    </NavigationStack>
  );
}
