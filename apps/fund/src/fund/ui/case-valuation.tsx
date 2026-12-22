"use client";

import { t } from "@tuja/i18n";
import { Section } from "@tuja/ui/components/section";
import {
  scenariosNow,
  type WrittenScenarios,
} from "../decisions/scenarios-now.ts";
import type { Close } from "../types.ts";
import { ScenarioStats } from "./scenario-stats.tsx";
import { usePriceNow } from "./use-live-position.ts";

/** The yearly returns that the manager's prices mean from the price now, the latest one that the page has, and by when it expects them. */
export function CaseValuation({
  written,
  latestClose,
  confidence,
  today,
}: {
  written: WrittenScenarios;
  latestClose: Close | null;
  confidence: number | null;
  /** The date that the yearly returns count from. */
  today: string;
}) {
  const price = usePriceNow(written.symbol, latestClose);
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
        scenarios={
          price === null
            ? written.scenarios
            : scenariosNow(written, price, today)
        }
        confidence={confidence}
      />
    </Section>
  );
}
