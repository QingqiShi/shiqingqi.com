"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { Text } from "@tuja/ui/components/text";
import { useDust } from "@tuja/ui/hooks/use-dust";
import { useDustAttractor } from "@tuja/ui/hooks/use-dust-attractor";
import { useEffectElement } from "@tuja/ui/hooks/use-effect-element";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { flex } from "@tuja/ui/primitives/flex.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, font, space } from "@tuja/ui/tokens.stylex";
import type { StyleProp } from "@tuja/ui/types";
import type { ReactNode } from "react";

// Each attractor reaches its own dust and no other case's: the cases sit further
// apart than the longest reach next to them.
const NEAR_REACH = 300;
const FAR_REACH = 760;
const PILLAR_REACH = 280;

interface CaseElementProps {
  /** Names the element for the end-to-end tests. */
  testId: string;
}

function Source({
  testId,
  token,
  css,
}: CaseElementProps & { token: string; css: StyleProp }) {
  const ref = useDust();
  return (
    <div
      ref={ref}
      data-effect-registered=""
      data-dust-test={testId}
      css={[flex.col, corner.radius_3, styles.source, css]}
    >
      <span css={[typeRole.label, styles.name]}>Dust</span>
      <span css={[typeRole.caption, styles.token]}>{token}</span>
    </div>
  );
}

function Attractor({ testId, reach }: CaseElementProps & { reach: number }) {
  const ref = useDustAttractor({ reach });
  return (
    <div
      ref={ref}
      data-effect-registered=""
      data-dust-test={testId}
      css={[flex.center, corner.radius_round, styles.surface, styles.attractor]}
    >
      <span css={[typeRole.label, styles.name]}>dust attractor</span>
      <span css={[typeRole.caption, styles.token]}>reach={reach}</span>
    </div>
  );
}

function Pillars() {
  const source = useDust();
  const attractor = useDustAttractor({ reach: PILLAR_REACH });
  return (
    <div css={[flex.row, styles.pillars]}>
      <div
        ref={source}
        data-effect-registered=""
        data-dust-test="pillar-source"
        css={[corner.radius_round, styles.pillar, styles.success]}
      />
      <div
        ref={attractor}
        data-effect-registered=""
        data-dust-test="pillar-attractor"
        css={[corner.radius_round, styles.surface, styles.pillar]}
      />
    </div>
  );
}

function Obstacle() {
  const ref = useEffectElement();
  return (
    <div
      ref={ref}
      data-effect-registered=""
      data-dust-test="obstacle"
      css={[flex.center, corner.radius_round, styles.surface, styles.obstacle]}
    >
      <Text as="span" look="caption" tone="muted" css={styles.token}>
        useEffectElement
      </Text>
    </div>
  );
}

function Case({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div css={stack.tight}>
      <Text look="bodySmall" tone="muted">
        {label}
      </Text>
      {children}
    </div>
  );
}

/**
 * Elements made for checking the dust effect: dust with no attractor in reach,
 * an attractor close to its dust, two pillars taller than a band so the flow
 * between them always crosses a band edge, and a far attractor past an obstacle.
 */
export function DustTestBench() {
  return (
    <div css={[flex.col, styles.bench]}>
      <Case label={t({ en: "No attractor in reach", zh: "范围内没有吸引器" })}>
        <div css={styles.stage}>
          <Source
            testId="alone-source"
            token="color.popover"
            css={styles.surface}
          />
        </div>
      </Case>

      <Case label={t({ en: "An attractor close by", zh: "近处的吸引器" })}>
        <div css={[styles.stage, styles.near]}>
          <Source
            testId="near-source"
            token="color.primary"
            css={styles.accent}
          />
          <Attractor testId="near-attractor" reach={NEAR_REACH} />
        </div>
      </Case>

      <Case
        label={t({
          en: "Two pillars taller than a band, so the flow crosses a band edge",
          zh: "两根比带更高的柱子，粒子流因此会跨过带的边缘",
        })}
      >
        <Pillars />
      </Case>

      <Case
        label={t({
          en: "An attractor far away, past an obstacle",
          zh: "远处的吸引器，中间隔着障碍物",
        })}
      >
        <div css={[styles.stage, styles.near, styles.far]}>
          <Source testId="far-source" token="color.info" css={styles.info} />
          <Obstacle />
          <Attractor testId="far-attractor" reach={FAR_REACH} />
        </div>
      </Case>
    </div>
  );
}

const styles = stylex.create({
  bench: {
    // This distance keeps each case out of the reach of the attractor in the next case.
    gap: space._14,
    containerType: "inline-size",
  },
  stage: {
    display: "flex",
    alignItems: "center",
  },
  near: {
    flexDirection: {
      default: "column",
      "@container (min-width: 35rem)": "row",
    },
    // The attractor must be in reach of its dust. This distance is part of the test.
    gap: space._12,
  },
  far: {
    flexDirection: {
      default: "column",
      "@container (min-width: 56rem)": "row",
    },
    justifyContent: "space-between",
  },
  pillars: {
    alignItems: "stretch",
    // The attractor must be in reach of its dust. This distance is part of the test.
    gap: space._12,
  },
  pillar: {
    inlineSize: space._8,
    // A band is 1.2 large viewport heights, so a band edge falls at least
    // 0.15 of one from either end.
    blockSize: "150lvh",
  },
  source: {
    justifyContent: "flex-end",
    inlineSize: space._13,
    blockSize: space._11,
    padding: space._3,
  },
  surface: {
    color: color.foreground,
    backgroundColor: color.popover,
    borderWidth: border.size_1,
    borderStyle: "solid",
    borderColor: color.border,
  },
  attractor: {
    flexDirection: "column",
    inlineSize: space._12,
    blockSize: space._12,
  },
  obstacle: {
    blockSize: space._8,
    paddingInline: space._4,
  },
  name: {
    fontWeight: font.weight_6,
  },
  token: {
    fontFamily: font.familyMono,
  },
  accent: {
    color: color.primaryForeground,
    backgroundColor: color.primary,
  },
  info: {
    color: color.infoForeground,
    backgroundColor: color.info,
  },
  success: {
    backgroundColor: color.success,
  },
});
