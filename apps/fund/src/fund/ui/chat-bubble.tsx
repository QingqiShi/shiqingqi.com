"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { cardSurface } from "@tuja/ui/components/card.stylex";
import { Text } from "@tuja/ui/components/text";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { rhythm, space } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";
import type { AgentLook } from "./agent-looks.ts";
import { AgentPortrait } from "./agent-sprite.tsx";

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
    textAlign: "start",
    maxInlineSize: "100%",
    paddingBlock: space._2,
    paddingInline: space._3,
  },
});

/** What an agent said, thought or wrote, beside its portrait. Long words show their start, and open in full on a tap. */
export function ChatBubble({
  look,
  heading,
  text,
  onOpen,
  children,
}: {
  look: AgentLook;
  /** Who and when; null right under words of the same agent. */
  heading: string | null;
  /** The words as plain text. */
  text: string;
  onOpen: (from: HTMLElement) => void;
  /** The words as they show when they are short. */
  children: ReactNode;
}) {
  const fullText = t({ en: "Read all {n} characters", zh: "全文 {n} 字" });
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
            {heading}
          </Text>
        )}
        {text.length > WHOLE ? (
          <button
            type="button"
            css={[
              buttonReset.base,
              cardSurface.base,
              cardSurface.interactive,
              styles.bubble,
              stack.text,
            ]}
            onClick={({ currentTarget }) => {
              onOpen(currentTarget);
            }}
          >
            <Text as="span" look="bodySmall" lines={5} measure="none">
              {text}
            </Text>
            <Text as="span" look="caption" tone="muted">
              {fullText.replace("{n}", text.length.toLocaleString("en-GB"))}
            </Text>
          </button>
        ) : (
          <div css={[cardSurface.base, styles.bubble]}>{children}</div>
        )}
      </div>
    </div>
  );
}
