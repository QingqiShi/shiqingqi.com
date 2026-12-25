"use client";

import { t } from "@tuja/i18n";
import { List } from "@tuja/ui/components/list";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { TeamText } from "#src/translation/team-text.tsx";
import { ChainDrawing } from "./chain-drawing.tsx";
import { PathRow } from "./path-row.tsx";

/** How many steps a view takes, and its weakest one in words: a press opens them all. */
export function ViewReasoning({
  path,
  steps,
  weakest,
  weakestStep,
}: {
  path: string;
  steps: number;
  /** The position of the weakest step, from 1, and what it says. */
  weakest: number;
  weakestStep: string;
}) {
  return (
    <Section
      level={2}
      look="heading"
      title={
        steps === 1
          ? t({ en: "One step of reasoning", zh: "只推了一步" })
          : t({
              en: "{n} steps, and step {k} is the weakest",
              zh: "推了 {n} 步，第 {k} 步最薄弱",
            })
              .replace("{n}", String(steps))
              .replace("{k}", String(weakest))
      }
    >
      <List form="plain">
        <PathRow path={path}>
          <span css={stack.item}>
            <ChainDrawing steps={steps} weakest={weakest} />
            <Text as="span" look="body">
              <TeamText lines={6}>{weakestStep}</TeamText>
            </Text>
          </span>
        </PathRow>
      </List>
    </Section>
  );
}
