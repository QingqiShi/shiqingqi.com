"use client";

import { t } from "@tuja/i18n";
import { Disclosure } from "@tuja/ui/components/disclosure";
import {
  scenariosNow,
  type WrittenScenarios,
} from "../decisions/scenarios-now.ts";
import { ScenarioStats } from "./scenario-stats.tsx";
import { useLivePositionOf } from "./use-live-position.ts";
import { ValuationTrack } from "./valuation-track.tsx";

/** What a case thinks its stock is worth, beside the price now: the latest one that the page has, and the latest close until then. */
export function CaseValuation({
  written,
  latestClose,
  confidence,
  today,
}: {
  written: WrittenScenarios;
  latestClose: { close: number; date: string } | null;
  confidence: number | null;
  /** The date that the yearly returns count from. */
  today: string;
}) {
  const live = useLivePositionOf(written.symbol);
  const atClose =
    latestClose === null
      ? null
      : { price: latestClose.close, date: latestClose.date };
  const price =
    live === undefined || live.price === null || live.priceDate === null
      ? atClose
      : { price: live.price, date: live.priceDate };
  const scenarios =
    price === null ? written.scenarios : scenariosNow(written, price, today);
  return (
    <>
      <ValuationTrack scenarios={scenarios} price={price?.price ?? null} />
      <Disclosure
        look="inline"
        summary={t({
          en: "By when, and what return",
          zh: "到什么时候，回报多少",
        })}
      >
        <ScenarioStats scenarios={scenarios} confidence={confidence} />
      </Disclosure>
    </>
  );
}
