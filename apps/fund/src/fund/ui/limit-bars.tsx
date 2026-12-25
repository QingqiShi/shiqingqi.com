"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Progress } from "@tuja/ui/components/progress";
import { progressTokens } from "@tuja/ui/components/progress.stylex";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { align, flex } from "@tuja/ui/primitives/flex.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { rhythm, space } from "@tuja/ui/tokens.stylex";
import { TeamTextSwap } from "#src/translation/team-text.tsx";
import {
  useTeamText,
  type TeamTextShown,
} from "#src/translation/use-team-texts.ts";
import type { LimitExposure } from "../orders/limit-exposures.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";
import { keyWords } from "./key-words.ts";
import { LeadFigure } from "./lead-figure.tsx";

const styles = stylex.create({
  bar: { paddingBlock: space._2 },
  head: {
    columnGap: rhythm.item,
    paddingBlockEnd: space._0,
  },
  name: { minInlineSize: 0, overflowWrap: "anywhere" },
  track: { backgroundColor: color.muted },
  quiet: {
    [progressTokens.indicatorColor]: `color-mix(in srgb, ${color.mutedForeground} 60%, ${color.muted})`,
  },
  under: { paddingBlockStart: space._0 },
});

function isAbove({ name, pct, limitPct }: LimitExposure): boolean {
  return name !== null && pct !== null && pct > limitPct;
}

/** The name of a risk or a stock: the team wrote the risk's. */
function useExposureName({ kind, name }: LimitExposure): TeamTextShown {
  const unnamed = t({ en: "No main risk named", zh: "没有写明主要风险" });
  const isTeams = kind === "risk" && name !== null;
  return useTeamText(isTeams ? keyWords(name) : (name ?? unnamed), isTeams);
}

/** The exposure that has used most of its own limit, as the figure that the page is about. */
export function NearestLimit({ exposure }: { exposure: LimitExposure }) {
  const { kind, name, pct, limitPct } = exposure;
  const texts = {
    risk: t({
      en: "{name}: the risk nearest to its limit of {limit}",
      zh: "{name}这一种风险，离 {limit} 的上限最近",
    }),
    stock: t({
      en: "{name}: the stock nearest to its limit of {limit}",
      zh: "{name} 这一只股票，离 {limit} 的上限最近",
    }),
    riskAbove: t({
      en: "{name}: this risk is above its limit of {limit}",
      zh: "{name}这一种风险，超过了 {limit} 的上限",
    }),
    stockAbove: t({
      en: "{name}: this stock is above its limit of {limit}",
      zh: "{name} 这一只股票，超过了 {limit} 的上限",
    }),
  };
  const label = useExposureName(exposure);
  if (name === null || pct === null) return null;
  return (
    <LeadFigure figure={formatPercent(pct)}>
      <TeamTextSwap
        text={texts[isAbove(exposure) ? (`${kind}Above` as const) : kind]
          .replace("{limit}", formatPercent(limitPct, { digits: 0 }))
          .replace("{name}", label.text)}
        translating={label.translating}
      />
    </LeadFigure>
  );
}

function LimitBar({
  exposure,
  isNearest,
}: {
  exposure: LimitExposure;
  isNearest: boolean;
}) {
  const { kind, name, symbols, value, pct, limitPct } = exposure;
  const label = useExposureName(exposure);
  const and = t({ en: ", ", zh: "、" });
  const ofLimit = t({
    en: "{pct}, limit {limit}",
    zh: "{pct}，上限 {limit}",
  });
  const share = pct === null ? "—" : formatPercent(pct);
  return (
    <FlowBlock as="li" css={styles.bar}>
      <div css={[flex.between, align.baseline, styles.head]}>
        <Text as="span" css={styles.name}>
          <TeamTextSwap {...label} />
        </Text>
        <Text as="span" weight="semibold" numeric>
          {share}
        </Text>
      </div>
      <FlowBlock>
        {name === null ? null : (
          <Progress
            size="lg"
            label={label.text}
            value={pct ?? 0}
            max={limitPct}
            aria-valuetext={ofLimit
              .replace("{pct}", share)
              .replace("{limit}", formatPercent(limitPct, { digits: 0 }))}
            css={[styles.track, !isNearest && styles.quiet]}
          />
        )}
        {kind === "risk" ? (
          <Text
            as="p"
            look="bodySmall"
            tone="muted"
            measure="none"
            numeric
            css={styles.under}
          >
            {`${symbols.join(and)} · ${formatMoney(value)}`}
          </Text>
        ) : null}
        {isAbove(exposure) ? (
          <Text as="p" look="bodySmall" tone="warning" css={styles.under}>
            {t({ en: "Above the limit: no buys", zh: "超过上限：不能再买" })}
          </Text>
        ) : null}
      </FlowBlock>
    </FlowBlock>
  );
}

/** Each exposure under one limit as a bar whose full track is the limit, so that a full bar means the fund may not buy more. */
export function LimitBars({
  title,
  limitPct,
  exposures,
  nearest,
}: {
  title: string;
  limitPct: number;
  exposures: readonly LimitExposure[];
  nearest: LimitExposure | null;
}) {
  return (
    <Section
      level={2}
      look="heading"
      title={title}
      actions={
        <Text as="span" look="bodySmall" tone="muted" numeric>
          {t({ en: "Limit {pct}", zh: "上限 {pct}" }).replace(
            "{pct}",
            formatPercent(limitPct, { digits: 0 }),
          )}
        </Text>
      }
    >
      {exposures.length === 0 ? null : (
        <ul css={stack.rows}>
          {exposures.map((exposure) => (
            <LimitBar
              key={exposure.name}
              exposure={exposure}
              isNearest={
                exposure.kind === nearest?.kind &&
                exposure.name === nearest.name
              }
            />
          ))}
        </ul>
      )}
    </Section>
  );
}
