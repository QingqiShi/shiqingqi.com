import * as stylex from "@stylexjs/stylex";
import { Link } from "@tuja/next-links/link";
import { breakpoints } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { row, stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { controlSize, font, space } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";
import { BuddyLogo } from "#src/pwa/buddy-logo.tsx";

/**
 * The narrow column under the wordmark that leads home. It takes its copy as
 * props, so the error screen, which has no translations, can use it too.
 */
export function BuddyFrame({
  brand,
  homeHref,
  trailing,
  children,
}: {
  /** The app name, translated by the caller. */
  brand: string;
  homeHref: string;
  /** Shown at the other end of the wordmark's row. */
  trailing?: ReactNode;
  children: ReactNode;
}) {
  return (
    <NavigationStack label={brand}>
      <div css={[stack.section, styles.column]}>
        <div css={[row.item, styles.top]}>
          <Link
            href={homeHref}
            {...stylex.props(
              a11y.focusRing,
              row.tight,
              typeRole.label,
              styles.brand,
            )}
          >
            <BuddyLogo css={styles.logo} />
            {brand}
          </Link>
          {trailing}
        </div>
        {children}
      </div>
    </NavigationStack>
  );
}

const styles = stylex.create({
  // Top padding stands in for the back button that other pages have at the top of the screen; this page has none.
  column: {
    inlineSize: "100%",
    maxInlineSize: space._15,
    marginInline: "auto",
    paddingBlockStart: { default: space._7, [breakpoints.md]: space._10 },
  },
  logo: {
    flexShrink: 0,
    inlineSize: controlSize._9,
    blockSize: controlSize._9,
  },
  top: {
    justifyContent: "space-between",
  },
  brand: {
    fontWeight: font.weight_6,
    color: color.mutedForeground,
    textDecoration: "none",
  },
});
