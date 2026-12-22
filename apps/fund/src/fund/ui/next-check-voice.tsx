"use client";

import { t } from "@tuja/i18n";
import { Text } from "@tuja/ui/components/text";
import { TeamText } from "#src/translation/team-text.tsx";
import { nextCheck } from "../decisions/next-check.ts";
import type { CaseSignalGroup } from "./case-signals.ts";
import { isYearAway } from "./display-date.ts";
import { Voice } from "./voice.tsx";

/** What the condition that shows is among the others of its group. */
type Place = "only" | "soonest" | "oneOf";

function useSource(kind: CaseSignalGroup["kind"]): Record<Place, string> {
  const wrongIf = {
    only: t({
      en: "The one sign that would show it wrong",
      zh: "唯一的看错信号",
    }),
    soonest: t({
      en: "The soonest of {n} signs that would show it wrong",
      zh: "{n} 个看错信号里最早的一个",
    }),
    oneOf: t({
      en: "One of {n} signs that would show it wrong",
      zh: "{n} 个看错信号之一",
    }),
  };
  const waitingFor = {
    only: t({ en: "The one thing we wait for", zh: "唯一在等的事" }),
    soonest: t({
      en: "The soonest of {n} things we wait for",
      zh: "在等的 {n} 件事里最早的一件",
    }),
    oneOf: t({
      en: "One of {n} things we wait for",
      zh: "在等的 {n} 件事之一",
    }),
  };
  const lookAgainIf = {
    only: t({
      en: "The one reason to look again",
      zh: "唯一会让经理重新看的情况",
    }),
    soonest: t({
      en: "The soonest of {n} reasons to look again",
      zh: "{n} 种会让经理重新看的情况里最早的一种",
    }),
    oneOf: t({
      en: "One of {n} reasons to look again",
      zh: "{n} 种会让经理重新看的情况之一",
    }),
  };
  return { wrongIf, waitingFor, lookAgainIf }[kind];
}

/** What would change the manager's mind, said by the condition of the group to look at first. */
export function NextCheckVoice({
  group: { kind, items },
  today,
  path,
}: {
  group: CaseSignalGroup;
  today: string;
  /** The page with every condition. */
  path: string;
}) {
  const source = useSource(kind);
  const passed = t({
    en: "{source}. Its date has passed.",
    zh: "{source}，日期已过",
  });
  const inYear = t({ en: "{source}, in {year}", zh: "{source}，{year}年" });
  const check = nextCheck(items, today);
  if (check === null) return null;
  const { checkBy } = check;
  const isPassed = checkBy !== null && checkBy < today;
  const place: Place =
    items.length === 1
      ? "only"
      : checkBy === null || isPassed
        ? "oneOf"
        : "soonest";
  const year = checkBy?.slice(0, 4) ?? "";
  // The calendar page beside the text has no year.
  const isFar = checkBy !== null && isYearAway(checkBy, today);
  return (
    <Voice
      who={checkBy === null ? null : { date: checkBy }}
      path={path}
      source={(isPassed ? passed : isFar ? inYear : "{source}")
        .replace("{source}", source[place])
        .replace("{n}", String(items.length))
        .replace("{year}", year)}
    >
      <Text as="span" lines={4}>
        <TeamText>{check.condition}</TeamText>
      </Text>
    </Voice>
  );
}
