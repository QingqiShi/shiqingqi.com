"use client";

import { TextSwap } from "@tuja/ui/components/text-swap";
import { MarkdownText } from "#src/fund/ui/markdown-text.tsx";
import { useTeamText } from "./use-team-texts.ts";

/** Markdown that the team wrote, in Chinese on a Chinese page. Until the translation arrives, it shows the team's own words. */
export function TeamMarkdown({
  keepLines,
  children,
}: {
  keepLines?: boolean;
  children: string;
}) {
  const { text, translating } = useTeamText(children);
  return (
    <TextSwap text={text} pending={translating}>
      {(words) => <MarkdownText keepLines={keepLines}>{words}</MarkdownText>}
    </TextSwap>
  );
}
