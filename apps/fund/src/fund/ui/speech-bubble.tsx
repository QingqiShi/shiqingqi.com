"use client";

import { CaretRightIcon } from "@phosphor-icons/react/dist/ssr/CaretRight";
import * as stylex from "@stylexjs/stylex";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { RouterLink } from "@tuja/next-links/router-link";
import { color } from "@tuja/ui/color.stylex";
import { cardSurface } from "@tuja/ui/components/card.stylex";
import { Skeleton } from "@tuja/ui/components/skeleton";
import { Text } from "@tuja/ui/components/text";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { row, stack } from "@tuja/ui/primitives/stack.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, shadow, space } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";
import { officeStage, officeStageTokens } from "./office-stage.stylex.ts";

const TAIL_SIDE = "1rem";

const styles = stylex.create({
  // Not positioned, because the tail takes its place from a box of the stage.
  bubble: {
    padding: space._3,
    color: color.cardForeground,
    textDecoration: "none",
    boxShadow: shadow._2,
  },
  tail: {
    position: "absolute",
    insetBlockStart: `calc(-1 * ${officeStage.tail})`,
    insetInlineStart: `calc(${officeStageTokens.managerX} - ${TAIL_SIDE} / 2)`,
    inlineSize: TAIL_SIDE,
    blockSize: TAIL_SIDE,
    boxSizing: "border-box",
    rotate: "45deg",
    borderStartStartRadius: border.radius_1,
    // A squircle would make the tip sharp.
    cornerStartStartShape: "round",
    borderStyle: "solid",
    borderColor: "inherit",
    borderBlockStartWidth: border.size_1,
    borderInlineStartWidth: border.size_1,
    borderBlockEndWidth: 0,
    borderInlineEndWidth: 0,
    backgroundColor: "inherit",
  },
  // The balanced lines of a heading would leave half of the bubble empty.
  words: { textWrap: "wrap" },
});

/** The place of a `SpeechBubble` that is still loading, also in the `bubble` of an `OfficeStage`. */
export function SpeechBubbleSkeleton() {
  return (
    <div css={[stack.tight, cardSurface.base, corner.radius_4, styles.bubble]}>
      <span aria-hidden css={styles.tail} />
      <Skeleton width="80%" height="1.5rem" />
      <Skeleton width="50%" height="1rem" />
    </div>
  );
}

/** What the manager says, in the `bubble` of an `OfficeStage`. A press opens `path`. */
export function SpeechBubble({
  path,
  note,
  children,
}: {
  path: string;
  note: ReactNode;
  children: ReactNode;
}) {
  return (
    <RouterLink
      href={getLocalePath(path, useLocale())}
      {...stylex.props(
        stack.tight,
        cardSurface.base,
        cardSurface.interactive,
        corner.radius_4,
        styles.bubble,
      )}
    >
      <span aria-hidden css={styles.tail} />
      <span css={[typeRole.h2, typeModifier.lines(6), styles.words]}>
        {children}
      </span>
      <Text as="span" look="bodySmall" tone="muted" css={row.tight}>
        {note}
        <CaretRightIcon weight="bold" aria-hidden />
      </Text>
    </RouterLink>
  );
}
