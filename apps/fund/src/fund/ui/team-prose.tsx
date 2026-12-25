"use client";

import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { TextSwap } from "@tuja/ui/components/text-swap";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { font } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";
import { useTeamText } from "#src/translation/use-team-texts.ts";
import { splitLead, widthOf } from "./lead-sentence.ts";

/** One paragraph up to this width, in Latin letters, is read at a glance. */
const SHORT = 240;

const styles = stylex.create({
  long: { [font.lineHeightBody]: "1.7" },
  // Between the text colour and the muted one, so that the leads stand out and a long read stays easy.
  soft: {
    color: `color-mix(in srgb, ${color.foreground} 55%, ${color.mutedForeground})`,
  },
});

/** The paragraphs of a text that the team wrote: each line is one. */
export function paragraphsOf(text: string): string[] {
  return text.split(/\n+/).filter((paragraph) => paragraph.trim() !== "");
}

/** A paragraph whose first sentence stands out from the rest. A paragraph of one sentence is plain. */
function LedParagraph({ children }: { children: string }) {
  const { lead, rest } = splitLead(children);
  if (rest.trim() === "") {
    return <Text as="p">{children}</Text>;
  }
  return (
    <Text as="p" css={styles.soft}>
      <Text as="span" weight="semibold">
        {lead}
      </Text>
      {rest}
    </Text>
  );
}

/** The paragraphs of a long text, so that a reader who only scans their first sentences gets the argument. `opening` is the rest of a paragraph whose first sentence stands above. */
export function LongProse({
  opening = "",
  paragraphs,
}: {
  opening?: string;
  paragraphs: readonly string[];
}) {
  return (
    <div css={[stack.item, styles.long]}>
      {opening.trim() === "" ? null : (
        <Text as="p" css={styles.soft}>
          {opening}
        </Text>
      )}
      {paragraphs.map((paragraph, index) => (
        <LedParagraph key={index}>{paragraph}</LedParagraph>
      ))}
    </div>
  );
}

function Prose({ children }: { children: string }) {
  const paragraphs = paragraphsOf(children);
  return paragraphs.length === 1 && widthOf(paragraphs[0]) <= SHORT ? (
    <Text as="p">{paragraphs[0]}</Text>
  ) : (
    <LongProse paragraphs={paragraphs} />
  );
}

/** Plain prose that the team wrote, at reading size. A long text is set as `LongProse`; a short one is one plain paragraph. */
export function TeamProse({ children }: { children: string }) {
  const { text, translating } = useTeamText(children);
  return (
    <TextSwap text={text} pending={translating}>
      {(words) => <Prose>{words}</Prose>}
    </TextSwap>
  );
}

/** `TeamProse` under a small label. */
export function LabelledProse({
  title,
  description,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: string;
}) {
  return (
    <Section level={2} title={title} description={description}>
      <TeamProse>{children}</TeamProse>
    </Section>
  );
}
