"use client";

import * as stylex from "@stylexjs/stylex";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Heading } from "@tuja/ui/components/heading";
import { Text } from "@tuja/ui/components/text";
import { TextSwap } from "@tuja/ui/components/text-swap";
import { row, stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import type { ComponentProps } from "react";
import { useTeamText } from "#src/translation/use-team-texts.ts";
import { splitLead, widthOf } from "./lead-sentence.ts";
import { Portrait } from "./portrait.tsx";
import { LongProse, paragraphsOf, TeamProse } from "./team-prose.tsx";

/** The widest first sentence, in Latin letters, that still reads as a heading. */
const LEAD_WIDTH = 160;

const styles = stylex.create({
  lead: { textWrap: "pretty" },
});

function LedWords({ children }: { children: string }) {
  const [first = "", ...others] = paragraphsOf(children);
  const { lead, rest } = splitLead(first);
  if (widthOf(lead) > LEAD_WIDTH) {
    return <LongProse paragraphs={[first, ...others]} />;
  }
  return (
    <div css={stack.item}>
      <Text as="p" css={[typeRole.h2, styles.lead]}>
        {lead}
      </Text>
      <LongProse opening={rest} paragraphs={others} />
    </div>
  );
}

function LedSpeech({ children }: { children: string }) {
  const { text, translating } = useTeamText(children);
  return (
    <TextSwap text={text} pending={translating}>
      {(words) => <LedWords>{words}</LedWords>}
    </TextSwap>
  );
}

/** What one side of a debate says, under who says it. Its first sentence leads, unless it is `compact`, for a place inside something else. */
export function Speech({
  by,
  title,
  compact = false,
  children,
}: {
  by: NonNullable<ComponentProps<typeof Portrait>["of"]>;
  title: string;
  compact?: boolean;
  children: string;
}) {
  return (
    <FlowBlock as="section" css={compact ? stack.tight : stack.item}>
      <div css={row.item}>
        <Portrait of={by} width={compact ? 2 : 3} />
        <Heading level={2} look={compact ? "h4" : "h3"}>
          {title}
        </Heading>
      </div>
      {compact ? (
        <TeamProse>{children}</TeamProse>
      ) : (
        <LedSpeech>{children}</LedSpeech>
      )}
    </FlowBlock>
  );
}
