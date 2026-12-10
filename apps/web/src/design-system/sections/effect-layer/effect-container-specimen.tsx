"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { EffectContainer } from "@tuja/ui/components/effect-container";
import { Text } from "@tuja/ui/components/text";
import { useEffectContainer } from "@tuja/ui/hooks/use-effect-container";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { flex } from "@tuja/ui/primitives/flex.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { border, rhythm, space } from "@tuja/ui/tokens.stylex";
import type { StyleProp } from "@tuja/ui/types";
import { DustTile, Attractor } from "./dust-tile.tsx";

// The page's attractor reaches past both cards, so it would pull their dust if the
// cards did not keep it apart.
const PAGE_REACH = 640;
const CARD_REACH = 220;

function Card({ title, dust }: { title: string; dust?: StyleProp }) {
  const container = useEffectContainer();
  return (
    <section
      ref={container}
      data-effect-registered=""
      css={[flex.col, corner.radius_3, styles.card]}
    >
      <EffectContainer value={container}>
        <Text look="bodySmall" weight="semibold">
          {title}
        </Text>
        <div css={[flex.between, styles.cardStage]}>
          <DustTile density={5} css={[styles.tile, dust]} />
          <Attractor reach={CARD_REACH} />
        </div>
      </EffectContainer>
    </section>
  );
}

/**
 * Two cards, each an Effect container with dust and an dust attractor of its
 * own, beside dust and an attractor on the page whose reach covers both cards.
 */
export function EffectContainerSpecimen() {
  return (
    <div css={styles.frame}>
      <div css={styles.specimen}>
        <Card title={t({ en: "Card A", zh: "卡片 A" })} />
        <div css={[stack.item, styles.page]}>
          <DustTile density={5} css={[styles.tile, styles.info]} />
          <Attractor reach={PAGE_REACH} />
        </div>
        <Card title={t({ en: "Card B", zh: "卡片 B" })} dust={styles.success} />
      </div>
    </div>
  );
}

const styles = stylex.create({
  frame: {
    containerType: "inline-size",
  },
  specimen: {
    display: "grid",
    gridTemplateColumns: {
      default: "1fr",
      "@container (min-width: 41rem)": "1fr auto 1fr",
    },
    alignItems: "center",
    gap: rhythm.group,
    paddingBlock: space._5,
  },
  card: {
    gap: rhythm.tight,
    padding: space._5,
    backgroundColor: color.popover,
    borderWidth: border.size_1,
    borderStyle: "solid",
    borderColor: color.border,
  },
  cardStage: {
    gap: rhythm.item,
    minBlockSize: space._12,
  },
  page: {
    alignItems: "center",
  },
  tile: {
    blockSize: space._9,
  },
  info: {
    color: color.infoForeground,
    backgroundColor: color.info,
  },
  success: {
    color: color.successForeground,
    backgroundColor: color.success,
  },
});
