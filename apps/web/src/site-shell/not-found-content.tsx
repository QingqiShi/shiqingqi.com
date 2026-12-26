"use client";

import { FilmSlateIcon } from "@phosphor-icons/react/dist/ssr/FilmSlate";
import { HouseIcon } from "@phosphor-icons/react/dist/ssr/House";
import { PackageIcon } from "@phosphor-icons/react/dist/ssr/Package";
import { PlantIcon } from "@phosphor-icons/react/dist/ssr/Plant";
import * as stylex from "@stylexjs/stylex";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { SupportedLocale } from "@tuja/i18n/types";
import { Link } from "@tuja/next-links/link";
import { breakpoints } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { Button } from "@tuja/ui/components/button";
import { CardDescription, CardTitle } from "@tuja/ui/components/card";
import { cardSurface } from "@tuja/ui/components/card.stylex";
import { Heading } from "@tuja/ui/components/heading";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { Text } from "@tuja/ui/components/text";
import { align, justify } from "@tuja/ui/primitives/flex.stylex";
import { transition } from "@tuja/ui/primitives/motion.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import {
  controlSize,
  font,
  measure,
  rhythm,
  safeArea,
  space,
} from "@tuja/ui/tokens.stylex";
import { ThemeSwitch } from "#src/theme/theme-switch.tsx";
import { LocaleSelector } from "./locale-selector.tsx";

const destinationIcons = {
  movieDatabase: FilmSlateIcon,
  buddy: PlantIcon,
  designSystem: PackageIcon,
};

interface NotFoundContentProps {
  locale: SupportedLocale;
  copy: {
    label: string;
    home: string;
    heading: string;
    description: string;
    backToHome: string;
    destinations: string;
    themeSwitch: [string, string];
    localeSelector: string;
  };
  destinations: {
    icon: keyof typeof destinationIcons;
    href: string;
    name: string;
    description: string;
  }[];
}

/**
 * What `NotFoundScreen` shows. It takes all its copy as props: the client
 * Bundle has no Translations for a `not-found.tsx`. That also rules out the
 * app's `Card`, which calls `t()` internally. So the destination links are
 * composed from `cardSurface`, the escape hatch that `@tuja/ui`'s `Card`
 * documents for a card that is a link.
 */
export function NotFoundContent({
  locale,
  copy,
  destinations,
}: NotFoundContentProps) {
  return (
    <NavigationStack
      label={copy.label}
      back={{ href: getLocalePath("/", locale), label: copy.home }}
      toolbar={
        <>
          <ThemeSwitch labels={copy.themeSwitch} />
          <LocaleSelector ariaLabel={copy.localeSelector} locale={locale} />
        </>
      }
    >
      <div css={[stack.group, justify.center, styles.screen]}>
        <div css={[stack.item, align.center]}>
          <div css={[stack.tight, align.center]}>
            <Text as="div" look="overline" tone="muted">
              404
            </Text>
            <Heading level={1} look="h1" align="center">
              {copy.heading}
            </Heading>
            <Text tone="muted" align="center" css={styles.lede}>
              {copy.description}
            </Text>
          </div>
          <Button
            href={getLocalePath("/", locale)}
            look="bright"
            icon={<HouseIcon weight="bold" role="presentation" />}
          >
            {copy.backToHome}
          </Button>
        </div>

        <nav css={styles.destinations} aria-label={copy.destinations}>
          {destinations.map((destination) => {
            const DestinationIcon = destinationIcons[destination.icon];
            return (
              <Link
                key={destination.href}
                href={destination.href}
                {...stylex.props(
                  stack.tight,
                  cardSurface.base,
                  cardSurface.interactive,
                  transition.colors,
                  styles.destination,
                )}
              >
                <span css={styles.destinationIcon}>
                  <DestinationIcon weight="fill" aria-hidden="true" />
                </span>
                {/* `level={2}` keeps the outline honest under the screen's `h1`. */}
                <CardTitle level={2}>{destination.name}</CardTitle>
                <CardDescription>{destination.description}</CardDescription>
              </Link>
            );
          })}
        </nav>
      </div>
    </NavigationStack>
  );
}

const styles = stylex.create({
  screen: {
    // Fills the viewport and centres the block in it, so a screen this short
    // doesn't sit in a column of dead space. The block start padding clears the
    // Shell's floating header controls, which content otherwise flows past. It
    // builds on the `space._10 + safe-area` expression that their own strip
    // uses.
    minBlockSize: "100dvh",
    paddingBlockStart: `calc(${space._10} + ${safeArea.blockStart} + ${space._5})`,
    paddingBlockEnd: space._9,
  },
  lede: {
    maxInlineSize: measure.short,
  },
  destinations: {
    display: "grid",
    gridTemplateColumns: {
      default: "1fr",
      [breakpoints.md]: "repeat(3, 1fr)",
    },
    gap: rhythm.item,
  },
  // Matches `Card`'s own padding, which `cardSurface` doesn't carry.
  destination: {
    paddingBlock: space._3,
    paddingInline: space._4,
    textDecoration: "none",
  },
  destinationIcon: {
    fontSize: controlSize._7,
    lineHeight: font.lineHeight_0,
    color: color.primaryText,
  },
});
