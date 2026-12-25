"use client";

import * as stylex from "@stylexjs/stylex";
import { Text } from "@tuja/ui/components/text";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";
import { TeamTextSwap } from "#src/translation/team-text.tsx";

const styles = stylex.create({
  // Safari 27 gives an inline-level button the height of its whole text when
  // `lines` clamps that text, so the button must be a flex item.
  event: { display: "flex", justifyContent: "center", textAlign: "center" },
  eventButton: { maxInlineSize: "100%" },
});

/** A quiet line in the chat, for what is not anyone's words. */
export function ChatEvent({
  text,
  translating = false,
  lines = 1,
  onOpen,
}: {
  text: string;
  /** The translation of the team's words in `text` is on its way. */
  translating?: boolean;
  /** The most lines it shows. */
  lines?: number;
  /** Called with the element when the reader taps the line; a line without it opens nothing. */
  onOpen?: (from: HTMLElement) => void;
}) {
  const words = (
    <Text as="span" look="caption" tone="muted">
      <TeamTextSwap text={text} translating={translating} lines={lines} />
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
