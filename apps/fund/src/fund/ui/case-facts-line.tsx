"use client";

import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import { MetaLine } from "@tuja/ui/components/meta-line";
import type { CaseView } from "../views/load-cases-page.ts";
import { formatPercent } from "./format-percent.ts";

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

/** The three scenarios as yearly returns. */
export function ScenarioLine({ scenarios }: { scenarios: Scenarios }) {
  return (
    <MetaLine
      facts={[
        t({ en: "Yearly return", zh: "年化回报" }),
        t({ en: "downside {pct}", zh: "悲观 {pct}" }).replace(
          "{pct}",
          yearly(scenarios.downside.annualisedReturnPct),
        ),
        t({ en: "base {pct}", zh: "基准 {pct}" }).replace(
          "{pct}",
          yearly(scenarios.base.annualisedReturnPct),
        ),
        t({ en: "upside {pct}", zh: "乐观 {pct}" }).replace(
          "{pct}",
          yearly(scenarios.upside.annualisedReturnPct),
        ),
      ]}
    />
  );
}

/** The kind of edge, the main risk and the confidence of a case. */
export function CaseFactsLine({ entry }: { entry: CaseView }) {
  return (
    <MetaLine
      facts={[
        <EdgeKindText key="edge" edgeKind={entry.edgeKind} />,
        t({ en: "Main risk: {risk}", zh: "主要风险：{risk}" }).replace(
          "{risk}",
          entry.mainRisk,
        ),
        t({
          en: "{pct} chance of base or better",
          zh: "达到基准的把握 {pct}",
        }).replace(
          "{pct}",
          formatPercent(entry.confidence * 100, { digits: 0 }),
        ),
      ]}
    />
  );
}
