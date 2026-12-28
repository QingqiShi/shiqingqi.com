"use client";

import * as stylex from "@stylexjs/stylex";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Heading } from "@tuja/ui/components/heading";
import { Text } from "@tuja/ui/components/text";
import { animate } from "@tuja/ui/primitives/motion.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { space } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";
import { TeamText } from "#src/translation/team-text.tsx";
import { TeamProse } from "./team-prose.tsx";

const styles = stylex.create({
  story: { paddingBlock: space._2 },
});

/** One line of a view's reasoning in words, or what would turn its conclusion round. */
export function LineStory({
  name,
  title,
  story,
}: {
  /** What stands above the title. */
  name?: ReactNode;
  /** Left out where the map above ends in it. */
  title?: string;
  story: string;
}) {
  return (
    <FlowBlock css={[stack.item, animate.fadeIn, styles.story]}>
      {title === undefined ? null : (
        <div css={stack.text}>
          {name === undefined ? null : (
            <Text as="span" look="bodySmall" tone="muted">
              {name}
            </Text>
          )}
          <Heading level={2} look="h3">
            <TeamText>{title}</TeamText>
          </Heading>
        </div>
      )}
      <TeamProse>{story}</TeamProse>
    </FlowBlock>
  );
}
