"use client";

import * as stylex from "@stylexjs/stylex";
import { Text } from "@tuja/ui/components/text";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";

const styles = stylex.create({
  // Safari 27 gives an inline-level button the height of its whole text when
  // `lines` clamps that text, so the button must be a flex item.
  event: { display: "flex", justifyContent: "center", textAlign: "center" },
  eventButton: { maxInlineSize: "100%" },
});

/** A quiet line in the chat, for what is not anyone's words. */
export function ChatEvent({
  lines = 1,
  onOpen,
  children,
}: {
  /** The most lines it shows. */
  lines?: number;
  /** Called with the element when the reader taps the line; a line without it opens nothing. */
  onOpen?: (from: HTMLElement) => void;
  children: string;
}) {
  const words = (
    <Text as="span" look="caption" tone="muted" lines={lines}>
      {children}
    </Text>
  );
  return (
    <div css={styles.event}>
      {onOpen === undefined ? (
        words
      ) : (
        <button
          type="button"
          css={[buttonReset.base, styles.eventButton]}
          onClick={({ currentTarget }) => {
            onOpen(currentTarget);
          }}
        >
          {words}
        </button>
      )}
    </div>
  );
}
