import * as stylex from "@stylexjs/stylex";
import { Heading } from "@tuja/ui/components/heading";
import { Text } from "@tuja/ui/components/text";
import { transition } from "@tuja/ui/primitives/motion.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { rhythm, space } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";

type RecordProps = {
  title: string;
  aside?: string;
  /** The drawing covers the note for now. */
  isAsideHidden?: boolean;
  children: ReactNode;
};

/** One record: a small title, a note at its end, and the drawing. */
export function Record({
  title,
  aside,
  isAsideHidden = false,
  children,
}: RecordProps) {
  return (
    <div css={stack.tight}>
      <div css={styles.head}>
        <Heading level={3} look="h4">
          {title}
        </Heading>
        {aside === undefined ? null : (
          <Text
            as="span"
            look="caption"
            tone="muted"
            align="end"
            css={[transition.opacity, isAsideHidden && styles.hidden]}
          >
            {aside}
          </Text>
        )}
      </div>
      {children}
    </div>
  );
}

const styles = stylex.create({
  head: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: rhythm.tight,
    minBlockSize: space._7,
  },
  hidden: {
    opacity: 0,
  },
});
