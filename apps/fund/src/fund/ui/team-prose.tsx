"use client";

import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { ReactNode } from "react";
import { useTeamText } from "#src/translation/use-team-texts.ts";

/** Plain prose that the team wrote, at reading size, each line of the text a paragraph. */
export function TeamProse({ children }: { children: string }) {
  const paragraphs = useTeamText(children)
    .text.split(/\n+/)
    .filter((paragraph) => paragraph.trim() !== "");
  return (
    <div css={stack.item}>
      {paragraphs.map((paragraph, index) => (
        <Text key={index} as="p">
          {paragraph}
        </Text>
      ))}
    </div>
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
