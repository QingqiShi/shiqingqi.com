"use client";

import * as stylex from "@stylexjs/stylex";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { RouterLink } from "@tuja/next-links/router-link";
import { pointer } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { Text } from "@tuja/ui/components/text";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, space } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";

const PRESSED = `color-mix(in srgb, ${color.muted}, ${color.foreground} 6%)`;

const styles = stylex.create({
  bubble: {
    maxInlineSize: "100%",
    boxSizing: "border-box",
    paddingBlock: space._2,
    paddingInline: space._3,
    borderEndEndRadius: border.radius_2,
    cornerEndEndShape: "squircle",
    color: color.foreground,
    textDecoration: "none",
    backgroundColor: {
      default: color.muted,
      ":active": { default: PRESSED, [pointer.canHover]: PRESSED },
      ":hover": { default: null, [pointer.canHover]: PRESSED },
    },
  },
});

/** A note that the user left the manager, in the user's own words, as the user's side of the diary. A press opens every note. */
export function NoteBubble({
  state,
  children,
}: {
  /** Whether the manager has read it. */
  state: ReactNode;
  children: string;
}) {
  return (
    <RouterLink
      href={getLocalePath("/manager/notes", useLocale())}
      {...stylex.props(
        stack.text,
        a11y.touchTarget,
        a11y.focusRing,
        corner.radius_4,
        styles.bubble,
      )}
    >
      <span css={[typeRole.body, typeModifier.verbatim, typeModifier.lines(4)]}>
        {children}
      </span>
      <Text as="span" look="caption" tone="muted">
        {state}
      </Text>
    </RouterLink>
  );
}
