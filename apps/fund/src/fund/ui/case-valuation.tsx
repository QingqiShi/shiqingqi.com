import { t } from "@tuja/i18n";
import { Section } from "@tuja/ui/components/section";
import type { ScenariosRecord } from "../decisions/case-record.ts";
import type { Confidence } from "../decisions/confidence-levels.ts";
import type { ExpectedReturn } from "../decisions/expected-return.ts";
import { ScenarioStats } from "./scenario-stats.tsx";

/** The manager's three prices for a stock, what it expects to gain and how sure it is. */
export function CaseValuation({
  scenarios,
  confidence,
  expected,
}: {
  scenarios: ScenariosRecord;
  confidence: Confidence | null | undefined;
  expected: ExpectedReturn | null;
}) {
  return (
    <Section
      level={2}
      look="heading"
      title={t({
        en: "What the manager thinks it is worth",
        zh: "经理的估价",
      })}
    >
      <ScenarioStats
        scenarios={scenarios}
        confidence={confidence}
        expected={expected}
      />
    </Section>
  );
}
