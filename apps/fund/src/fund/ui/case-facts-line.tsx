"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Badge } from "@tuja/ui/components/badge";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Stat, StatGroup } from "@tuja/ui/components/stat";
import type { CaseView } from "../views/load-cases-page.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";
import { toneOf } from "./tone-of.ts";

type Scenarios = CaseView["scenarios"];

/** What kind of edge a case claims, in a few words. */
export function EdgeKindText({ edgeKind }: { edgeKind: CaseView["edgeKind"] }) {
  switch (edgeKind) {
    case "fact":
      return t({ en: "The market has a fact wrong", zh: "市场看错了事实" });
    case "price":
      return t({ en: "Sellers push the price", zh: "抛售压低了价格" });
    case "view":
      return t({
        en: "The market misjudges a change",
        zh: "市场误判了行业变化",
      });
  }
}

/** Whether a scored case or cash view was right; nothing while it has no outcome. */
export function OutcomeBadge({
  outcome,
}: {
  outcome: { result: "right" | "wrong" } | null;
}) {
  if (outcome === null) return null;
  return outcome.result === "right" ? (
    <Badge intent="success">{t({ en: "Right", zh: "判断正确" })}</Badge>
  ) : (
    <Badge intent="destructive">{t({ en: "Wrong", zh: "判断错误" })}</Badge>
  );
}

function yearly(pct: number | null): string {
  return pct === null ? "—" : formatPercent(pct, { signed: true });
}

function ScenarioStat({
  label,
  scenario,
  withTarget,
}: {
  label: string;
  scenario: Scenarios["base"];
  withTarget: boolean;
}) {
  const locale = useLocale();
  const pct = scenario.annualisedReturnPct;
  const tone = pct === null ? "default" : toneOf(pct, 1);
  return (
    <Stat
      label={label}
      value={yearly(pct)}
      intent={tone}
      detail={
        withTarget
          ? t({ en: "{price} by {date}", zh: "{date}前 {price}" })
              .replace("{price}", formatMoney(scenario.price))
              .replace("{date}", displayDate(scenario.by, locale, "dayYear"))
          : undefined
      }
    />
  );
}

/**
 * The three scenarios as yearly returns, and the chance of the base case or
 * better. `withTargets` adds each scenario's price and date under its return.
 * `size` is the `StatGroup`'s: `sm` for a row whose title must lead.
 */
export function ScenarioStats({
  scenarios,
  confidence,
  withTargets = false,
  size,
}: {
  scenarios: Scenarios;
  confidence: number;
  withTargets?: boolean;
  size?: "sm" | "md";
}) {
  return (
    <StatGroup look="plain" size={size}>
      <ScenarioStat
        label={t({ en: "Downside, yearly", zh: "悲观年化" })}
        scenario={scenarios.downside}
        withTarget={withTargets}
      />
      <ScenarioStat
        label={t({ en: "Base, yearly", zh: "基准年化" })}
        scenario={scenarios.base}
        withTarget={withTargets}
      />
      <ScenarioStat
        label={t({ en: "Upside, yearly", zh: "乐观年化" })}
        scenario={scenarios.upside}
        withTarget={withTargets}
      />
      <Stat
        label={t({ en: "Base-or-better odds", zh: "达到基准的把握" })}
        value={formatPercent(confidence * 100, { digits: 0 })}
      />
    </StatGroup>
  );
}

/** The label of a case's proof: what will show it, by its date. */
export function ProofTitle({ proofBy }: { proofBy: string }) {
  const locale = useLocale();
  return t({
    en: "What will show it, by {date}",
    zh: "{date}前用什么证明",
  }).replace("{date}", displayDate(proofBy, locale, "dayYear"));
}

/** The kind of edge and the main risk of a case. */
export function CaseFactsLine({ entry }: { entry: CaseView }) {
  return (
    <MetaLine
      facts={[
        <EdgeKindText key="edge" edgeKind={entry.edgeKind} />,
        t({ en: "Main risk: {risk}", zh: "主要风险：{risk}" }).replace(
          "{risk}",
          entry.mainRisk,
        ),
      ]}
    />
  );
}
