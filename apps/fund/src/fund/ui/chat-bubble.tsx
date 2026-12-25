"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { cardSurface } from "@tuja/ui/components/card.stylex";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Text } from "@tuja/ui/components/text";
import { TextSwap } from "@tuja/ui/components/text-swap";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { absoluteFill } from "@tuja/ui/primitives/layout.stylex";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { rhythm, space } from "@tuja/ui/tokens.stylex";
import { useRef } from "react";
import { TeamTextSwap } from "#src/translation/team-text.tsx";
import type { TeamTextShown } from "#src/translation/use-team-texts.ts";
import type { AgentLook } from "./agent-looks.ts";
import { AgentPortrait } from "./agent-sprite.tsx";
import { MarkdownText } from "./markdown-text.tsx";
import { plainText } from "./plain-text.ts";

/** The longest message, in characters, that a bubble shows in full. */
const WHOLE = 220;

const styles = stylex.create({
  row: { display: "flex", alignItems: "flex-start", gap: rhythm.tight },
  avatar: {
    inlineSize: "2.5rem",
    blockSize: "2.5rem",
    flexShrink: 0,
  },
  body: { minInlineSize: 0, flexGrow: 1, alignItems: "flex-start" },
  bubble: {
    position: "relative",
    textAlign: "start",
    maxInlineSize: "100%",
    paddingBlock: space._2,
    paddingInline: space._3,
  },
});

const isLong = (words: string) => plainText(words).length > WHOLE;

/** The words of a bubble: in full, or the start of long ones and how long they are. */
function BubbleWords({ children }: { children: string }) {
  const fullText = useFullText();
  if (!isLong(children)) return <MarkdownText>{children}</MarkdownText>;
  return (
    <div css={stack.text}>
      <Text as="span" look="bodySmall" lines={5} measure="none">
        {plainText(children)}
      </Text>
      <Text as="span" look="caption" tone="muted">
        {fullText(children)}
      </Text>
    </div>
  );
}

function useFullText(): (words: string) => string {
  const fullText = t({ en: "Read all {n} characters", zh: "全文 {n} 字" });
  return (words) =>
    fullText.replace("{n}", plainText(words).length.toLocaleString("en-GB"));
}

/** What an agent said, thought or wrote, beside its portrait. Long words show their start, and open in full on a tap. */
export function ChatBubble({
  look,
  heading,
  words,
  onOpen,
}: {
  look: AgentLook;
  /** Who and when; null right under words of the same agent. */
  heading: TeamTextShown | null;
  /** The words as markdown; null when the agent wrote nothing. */
  words: TeamTextShown | null;
  onOpen: (from: HTMLElement) => void;
}) {
  const fullText = useFullText();
  const bubbleRef = useRef<HTMLElement>(null);
  const opens = words !== null && isLong(words.text);
  return (
    <div css={styles.row}>
      <div css={styles.avatar} aria-hidden>
        {heading === null ? null : (
          <svg viewBox="-1 -18 18 19" width="100%" height="100%">
            <AgentPortrait look={look} />
          </svg>
        )}
      </div>
      <div css={[stack.tight, styles.body]}>
        {heading === null ? null : (
          <Text as="span" look="caption" tone="muted">
            <TeamTextSwap {...heading} />
          </Text>
        )}
        <FlowBlock
          surface
          ref={bubbleRef}
          css={[
            cardSurface.base,
            opens && cardSurface.interactive,
            styles.bubble,
          ]}
        >
          {words === null ? (
            <Text as="p" look="bodySmall" tone="muted">
              {t({ en: "Wrote nothing.", zh: "没有写内容。" })}
            </Text>
          ) : (
            <TextSwap text={words.text} pending={words.translating}>
              {(shown) => <BubbleWords>{shown}</BubbleWords>}
            </TextSwap>
          )}
          {opens ? (
            <button
              type="button"
              aria-label={fullText(words.text)}
              css={[
                buttonReset.base,
                a11y.focusRingInset,
                corner.radius_3,
                absoluteFill.all,
              ]}
              onClick={() => {
                if (bubbleRef.current !== null) onOpen(bubbleRef.current);
              }}
            />
          ) : null}
        </FlowBlock>
      </div>
    </div>
  );
}
