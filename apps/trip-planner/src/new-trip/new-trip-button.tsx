"use client";

import { PlusIcon } from "@phosphor-icons/react/dist/ssr/Plus";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import {
  TabViewIconsOnly,
  TabViewLabelsOnly,
} from "@tuja/ui/components/tab-view";
import { tabViewWidth } from "@tuja/ui/primitives/view-width.stylex";
import type { StyleProp } from "@tuja/ui/types";
import { useNewTripHref } from "./use-new-trip-href.ts";

/** A link to the New trip page, where the user starts a trip in a conversation with the assistant. For example, it is the action of an empty trip list. */
export function NewTripButton({
  iconOnly = false,
  size = "md",
  quiet = false,
  css,
}: {
  iconOnly?: boolean;
  size?: "md" | "lg";
  /** Uses the default button look instead of the primary look, where New trip is one action among others, such as the top of the sidebar. */
  quiet?: boolean;
  css?: StyleProp;
}) {
  const href = useNewTripHref();
  const label = t({ en: "New trip", zh: "新建行程" });
  return (
    <Button
      look={quiet ? undefined : "primary"}
      size={size}
      icon={<PlusIcon weight="bold" />}
      aria-label={iconOnly ? label : undefined}
      css={css}
      href={href}
    >
      {iconOnly ? null : label}
    </Button>
  );
}

/** The New trip button at the top of the sidebar, and an icon in the rail. */
export function NewTripRailAction() {
  return (
    <div css={styles.railLine}>
      <TabViewIconsOnly>
        <NewTripButton iconOnly size="lg" quiet />
      </TabViewIconsOnly>
      <TabViewLabelsOnly>
        <NewTripButton css={styles.wide} quiet />
      </TabViewLabelsOnly>
    </div>
  );
}

/**
 * The New trip button in the empty trip list, shown only where the rail
 * shows. Where the tab bar shows, `NewTripFloatingButton` is the action
 * instead, within reach of the thumb.
 */
export function NewTripEmptyAction() {
  return (
    <div css={styles.railOnly}>
      <NewTripButton />
    </div>
  );
}

/** The New trip button over the trip list, within reach of the thumb. It shows only where the tab bar shows, not the rail. */
export function NewTripFloatingButton() {
  return (
    <div css={styles.barOnly}>
      <NewTripButton size="lg" />
    </div>
  );
}

const styles = stylex.create({
  railLine: {
    gridColumn: "1 / -1",
    justifySelf: "stretch",
    textAlign: "center",
  },
  wide: {
    inlineSize: "100%",
  },
  barOnly: {
    display: { default: "block", [tabViewWidth.fromRail]: "none" },
  },
  railOnly: {
    display: { default: "none", [tabViewWidth.fromRail]: "block" },
  },
});
