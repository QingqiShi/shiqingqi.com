"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Badge } from "@tuja/ui/components/badge";
import { Stat, StatGroup } from "@tuja/ui/components/stat";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { EdgeKind, ScenariosRecord } from "../decisions/case-record.ts";
import type { Confidence } from "../decisions/confidence-levels.ts";
import type { ExpectedReturn } from "../decisions/expected-return.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { formatReturn } from "./format-percent.ts";
import { useConfidenceWord } from "./use-confidence-word.ts";

/** What kind of edge a case claims, in a few words. */
export function EdgeKindText({ edgeKind }: { edgeKind: EdgeKind }) {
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
  outcome: { result: "right" | "wrong" } | null | undefined;
}) {
  if (outcome === null || outcome === undefined) return null;
  return outcome.result === "right" ? (
    <Badge intent="success">{t({ en: "Right", zh: "判断正确" })}</Badge>
  ) : (
    <Badge intent="destructive">{t({ en: "Wrong", zh: "判断错误" })}</Badge>
  );
}

function ScenarioStat({
  label,
  scenario,
}: {
  label: string;
  scenario: ScenariosRecord["base"];
}) {
  const locale = useLocale();
  return (
    <Stat
      label={label}
      value={formatMoney(scenario.price)}
      detail={t({ en: "By {date}", zh: "{date}前" }).replace(
        "{date}",
        displayDate(scenario.by, locale, "dayYear"),
      )}
    />
  );
}

function ExpectedReturnStat({ expected }: { expected: ExpectedReturn }) {
  const locale = useLocale();
  const texts = {
    averageCost: {
      label: t({ en: "Expected return", zh: "预期回报，按买入均价" }),
      detail: t({ en: "On cost, by {date}", zh: "{date}前" }),
    },
    priceAtWriting: {
      label: t({ en: "Expected return", zh: "预期回报，按写时价格" }),
      detail: t({ en: "At writing, by {date}", zh: "{date}前" }),
    },
  };
  const { label, detail } = texts[expected.from];
  return (
    <Stat
      label={label}
      value={formatReturn(expected.pct)}
      detail={detail.replace(
        "{date}",
        displayDate(expected.by, locale, "dayYear"),
      )}
    />
  );
}

function ConfidenceStat({ confidence }: { confidence: Confidence }) {
  return (
    <Stat
      label={t({ en: "Confidence", zh: "判断对的把握" })}
      value={useConfidenceWord(confidence)}
    />
  );
}

/** What the stock gains when the manager's judgement is right and how sure the manager is of that, then the manager's three prices, each with what it means; each only where the case has it. */
export function ScenarioStats({
  scenarios,
  confidence,
  expected,
}: {
  scenarios: ScenariosRecord | null | undefined;
  confidence: Confidence | null | undefined;
  expected: ExpectedReturn | null;
}) {
  const hasConfidence = confidence !== null && confidence !== undefined;
  if (!scenarios && !hasConfidence) return null;
  return (
    <div css={stack.item}>
      <StatGroup look="plain">
        {expected === null ? null : <ExpectedReturnStat expected={expected} />}
        {hasConfidence ? <ConfidenceStat confidence={confidence} /> : null}
      </StatGroup>
      {scenarios ? (
        <StatGroup look="plain">
          <ScenarioStat
            label={t({ en: "High: manager right", zh: "好：判断对了" })}
            scenario={scenarios.upside}
          />
          <ScenarioStat
            label={t({
              en: "Base: market's view",
              zh: "基准：市场现在的预期",
            })}
            scenario={scenarios.base}
          />
          <ScenarioStat
            label={t({ en: "Low: manager wrong", zh: "差：判断错了" })}
            scenario={scenarios.downside}
          />
        </StatGroup>
      ) : null}
    </div>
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
