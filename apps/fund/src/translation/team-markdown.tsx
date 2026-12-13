"use client";

import { t } from "@tuja/i18n";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useEffect, useState } from "react";
import { MarkdownText } from "#src/fund/ui/markdown-text.tsx";
import { useTeamText } from "./use-team-texts.ts";

/** How long a translation may take before the text says that it is translating, so that a kept translation arrives without the note. */
const NOTE_DELAY_MS = 400;

/** Markdown that the team wrote, in Chinese on a Chinese page. While a translation takes a while, it shows the team's own words and says that it is translating. */
export function TeamMarkdown({
  keepLines,
  children,
}: {
  keepLines?: boolean;
  children: string;
}) {
  const { text, translating } = useTeamText(children);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!translating) return;
    const timer = setTimeout(() => {
      setSlow(true);
    }, NOTE_DELAY_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [translating]);

  if (!(translating && slow)) {
    return <MarkdownText keepLines={keepLines}>{text}</MarkdownText>;
  }
  return (
    <div css={stack.tight} aria-busy>
      <Text as="p" look="caption" tone="muted">
        {t({ en: "Translating…", zh: "正在翻译…" })}
      </Text>
      <MarkdownText keepLines={keepLines}>{text}</MarkdownText>
    </div>
  );
}
