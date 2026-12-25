import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { getLocale } from "@tuja/i18n/server-locale";
import { Link } from "@tuja/next-links/link";
import { breakpoints } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { row, stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { controlSize, font, space } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";
import { TripsLogo } from "#src/shell/trips-logo.tsx";

/** The narrow column of the sign-in, sign-up and recovery pages, under the wordmark that links home. */
export function AuthFrame({ children }: { children: ReactNode }) {
  const brand = t({ en: "Trips", zh: "旅行计划" });
  return (
    <NavigationStack label={brand}>
      <div css={[stack.section, styles.column]}>
        <Link
          href={getLocalePath("/", getLocale())}
          {...stylex.props(
            a11y.focusRing,
            row.tight,
            typeRole.label,
            styles.brand,
          )}
        >
          <TripsLogo css={styles.logo} />
          {brand}
        </Link>
        {children}
      </div>
    </NavigationStack>
  );
}

const styles = stylex.create({
  // Sits below the top of the screen, because a page with no back link has nothing there.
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
  brand: {
    alignSelf: "flex-start",
    fontWeight: font.weight_6,
    color: color.mutedForeground,
    textDecoration: "none",
  },
});
