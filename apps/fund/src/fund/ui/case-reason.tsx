"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { color } from "@tuja/ui/color.stylex";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Section } from "@tuja/ui/components/section";
import { pageGutter } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { border, rhythm } from "@tuja/ui/tokens.stylex";
import { TeamText } from "#src/translation/team-text.tsx";
import { caseReasonText } from "../decisions/case-reason-text.ts";
import type { CaseRecord } from "../decisions/case-record.ts";
import type { CaseCondition } from "../decisions/decisions-schema.ts";
import { CaseReasonTitle } from "./case-reason-title.tsx";
import type { CaseSignalGroup } from "./case-signals.ts";
import { displayDate } from "./display-date.ts";
import { keyWords } from "./key-words.ts";
import { EdgeKindText, ProofTitle } from "./scenario-stats.tsx";
import { Speech } from "./speech.tsx";
import { LabelledProse } from "./team-prose.tsx";

/** From this width on, the page column leaves a margin wider than the gutter. */
const BESIDE_MARGIN = "@container (width >= 52rem)";

const styles = stylex.create({
  // The text on the band stays in the page column, and on a phone the band runs to both edges of the screen.
  band: {
    marginInlineStart: `calc(-1 * ${pageGutter.inlineStart})`,
    marginInlineEnd: `calc(-1 * ${pageGutter.inlineEnd})`,
    paddingInlineStart: pageGutter.inlineStart,
    paddingInlineEnd: pageGutter.inlineEnd,
    paddingBlock: rhythm.group,
    backgroundColor: color.muted,
    borderRadius: { default: null, [BESIDE_MARGIN]: border.radius_3 },
    cornerShape: { default: null, [BESIDE_MARGIN]: "squircle" },
  },
});

/** Why the fund decided as it did, in full. */
export function CaseReason({ entry }: { entry: CaseRecord }) {
  const reason = caseReasonText(entry);
  const take = entry.whyWrong;
  const isOwn = entry.decision === "own";
  const edge =
    entry.edgeKind === undefined ? undefined : (
      <EdgeKindText edgeKind={entry.edgeKind} />
    );
  return (
    <div css={stack.group}>
      {isOwn || reason === "" ? null : (
        <LabelledProse
          title={<CaseReasonTitle decision={entry.decision} isHeld={false} />}
        >
          {reason}
        </LabelledProse>
      )}
      {entry.marketBelieves === undefined ||
      (!isOwn && entry.marketBelieves === reason) ? null : (
        <LabelledProse
          title={
            entry.bet === undefined
              ? t({ en: "What the market believes", zh: "市场怎么看" })
              : t({
                  en: "What the price assumes",
                  zh: "现在的价格假设了什么",
                })
          }
        >
          {entry.marketBelieves}
        </LabelledProse>
      )}
      {entry.bet === undefined ? null : (
        <LabelledProse title={t({ en: "Our bet", zh: "我们赌什么" })}>
          {entry.bet}
        </LabelledProse>
      )}
      {take === undefined || (!isOwn && take === reason) ? null : (
        <LabelledProse
          title={
            entry.decision === "pass"
              ? t({ en: "The manager's take", zh: "经理怎么看" })
              : t({ en: "Why the market is wrong", zh: "市场错在哪" })
          }
          description={entry.decision === "pass" ? undefined : edge}
        >
          {take}
        </LabelledProse>
      )}
      {entry.proof === undefined || entry.proofBy === undefined ? null : (
        <LabelledProse title={<ProofTitle proofBy={entry.proofBy} />}>
          {entry.proof}
        </LabelledProse>
      )}
      {entry.mainRisk === undefined ? null : (
        <LabelledProse title={t({ en: "Main risk", zh: "主要风险" })}>
          {keyWords(entry.mainRisk)}
        </LabelledProse>
      )}
      {entry.outcome?.note == null ? null : (
        <LabelledProse
          title={t({ en: "What showed the outcome", zh: "结果的依据" })}
        >
          {entry.outcome.note}
        </LabelledProse>
      )}
    </div>
  );
}

/** What each group of a case's signals is for, as a title. */
export function SignalsTitle({ kind }: { kind: CaseSignalGroup["kind"] }) {
  switch (kind) {
    case "wrongIf":
      return t({ en: "What would show it wrong", zh: "什么情况说明看错了" });
    case "waitingFor":
      return t({ en: "What we wait for", zh: "在等什么" });
    case "lookAgainIf":
      return t({
        en: "When we would look again",
        zh: "什么情况会重新看",
      });
  }
}

/** Conditions, each with the date by which it can be checked, when it has one. */
export function ConditionList({
  items,
}: {
  items: readonly Pick<CaseCondition, "condition" | "checkBy">[];
}) {
  const locale = useLocale();
  const checkBy = t({ en: "Check by {date}", zh: "{date}前检验" });
  return (
    <List form="plain">
      {items.map((item) => (
        <ListRow
          key={item.condition}
          wrap
          detail={
            item.checkBy === null
              ? undefined
              : checkBy.replace(
                  "{date}",
                  displayDate(item.checkBy, locale, "dayYear"),
                )
          }
        >
          <TeamText>{item.condition}</TeamText>
        </ListRow>
      ))}
    </List>
  );
}

/** The case against, and the manager's answer to it, each in its own voice. */
export function CaseAgainst({
  against,
  answer,
  compact = false,
}: {
  against: string;
  answer: string | null | undefined;
  /** For a place inside something else. On a page of its own each side opens with a lead, and the answer stands on a band. */
  compact?: boolean;
}) {
  return (
    <div css={stack.group}>
      <Speech
        by="bear"
        title={t({ en: "The other side", zh: "反方" })}
        compact={compact}
      >
        {against}
      </Speech>
      {answer == null ? null : (
        <FlowBlock surface={!compact} css={compact ? null : styles.band}>
          <Speech
            by="manager"
            title={t({ en: "The manager's answer", zh: "经理的回应" })}
            compact={compact}
          >
            {answer}
          </Speech>
        </FlowBlock>
      )}
    </div>
  );
}

/** Every group of a case's signals, each under its title. */
export function SignalGroups({
  groups,
}: {
  groups: readonly CaseSignalGroup[];
}) {
  return groups.map(({ kind, items }) => (
    <Section key={kind} level={2} title={<SignalsTitle kind={kind} />}>
      <ConditionList items={items} />
    </Section>
  ));
}
