"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Card } from "@tuja/ui/components/card";
import { Text } from "@tuja/ui/components/text";
import { useCaustic } from "@tuja/ui/hooks/use-caustic";
import { useFlowChange } from "@tuja/ui/hooks/use-flow-change";
import { indigo } from "@tuja/ui/palette/indigo.stylex";
import { pink } from "@tuja/ui/palette/pink.stylex";
import { absoluteFill } from "@tuja/ui/primitives/layout.stylex";
import { animate } from "@tuja/ui/primitives/motion.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { useLayoutEffect, useState } from "react";

/** Takes the place of today's list when the user closes its last to-do. Light falls into it once. */
export function DayClearedCard({ upcomingCount }: { upcomingCount: number }) {
  const [isOpen, setIsOpen] = useState(false);
  const flowChange = useFlowChange();
  const lightRef = useCaustic();
  useLayoutEffect(() => {
    if (isOpen) return;
    flowChange(() => {
      setIsOpen(true);
    });
  }, [isOpen, flowChange]);
  if (!isOpen) return null;
  return (
    <Card
      ref={lightRef}
      data-effect-content
      css={[animate.fadeIn, styles.card]}
    >
      <div
        aria-hidden
        data-effect-omit
        css={[absoluteFill.all, animate.fadeIn, styles.still]}
      />
      <div css={[stack.tight, styles.words]}>
        <p css={[typeRole.h1, styles.line]}>
          {t({
            en: "Everything for today is done.",
            zh: "今天的事，都做完了。",
          })}
        </p>
        {upcomingCount > 0 ? (
          <Text as="p" look="bodySmall" tone="muted">
            {t({
              en: "Coming up: {count}",
              zh: "接下来还有 {count} 件",
            }).replace("{count}", String(upcomingCount))}
          </Text>
        ) : null}
      </div>
    </Card>
  );
}

const styles = stylex.create({
  card: {
    position: "relative",
    overflow: "hidden",
    minBlockSize: "16rem",
    justifyContent: "flex-end",
  },
  // Shows only where the effect layer does not cover it. The delay keeps it
  // from flashing before the light comes on.
  still: {
    animationDelay: "1s",
    animationFillMode: "backwards",
    backgroundImage: `radial-gradient(110% 75% at 100% 0%, color-mix(in srgb, ${pink._60} 45%, transparent), color-mix(in srgb, ${indigo._50} 30%, transparent) 45%, transparent 100%)`,
  },
  words: {
    position: "relative",
  },
  line: {
    margin: 0,
    maxInlineSize: "9em",
    textWrap: "balance",
  },
});
