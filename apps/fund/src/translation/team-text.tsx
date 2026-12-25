"use client";

import { TextSwap } from "@tuja/ui/components/text-swap";
import { useTeamText, type TeamTextShown } from "./use-team-texts.ts";

interface LinesProps {
  /** The most lines it shows. As `TextSwap` takes it. */
  lines?: number;
}

/** A plain text that has words of the team in it, as `useTeamTexts` gives them. It stands alone in its block, so words that stand in a sentence come with the whole sentence. */
export function TeamTextSwap({
  text,
  translating,
  lines,
}: TeamTextShown & LinesProps) {
  return <TextSwap as="span" text={text} pending={translating} lines={lines} />;
}

/** A plain text that the team wrote, in Chinese on a Chinese page. It stands alone in its block. */
export function TeamText({
  lines,
  children,
}: LinesProps & { children: string }) {
  return <TeamTextSwap {...useTeamText(children)} lines={lines} />;
}
