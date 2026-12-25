"use client";

import * as stylex from "@stylexjs/stylex";
import { useLocale } from "@tuja/i18n/use-locale";
import { color } from "@tuja/ui/color.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, font, space } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";
import { dateParts } from "./display-date.ts";
import { PathRow } from "./path-row.tsx";
import { Portrait } from "./portrait.tsx";

const styles = stylex.create({
  tile: {
    inlineSize: "2.75rem",
    overflow: "hidden",
    textAlign: "center",
    borderWidth: border.size_1,
    borderStyle: "solid",
    borderColor: color.foreground,
  },
  month: {
    display: "block",
    color: color.background,
    backgroundColor: color.foreground,
  },
  day: {
    display: "block",
    paddingBlock: space._0,
    fontWeight: font.weight_6,
  },
  // The tile takes the width of a portrait, so that the texts start on one line.
  slot: {
    inlineSize: "3rem",
    display: "flex",
    justifyContent: "center",
  },
  // The balanced lines of a heading would leave part of the row empty.
  lead: { textWrap: "wrap" },
});

/** A date as a page of a tear-off calendar. */
function DateTile({ date }: { date: string }) {
  const { month, day } = dateParts(date, useLocale());
  return (
    <span css={[corner.radius_2, styles.tile]}>
      <span css={[typeRole.caption, typeModifier.numeric, styles.month]}>
        {month}
      </span>
      <span css={[typeRole.h3, typeModifier.numeric, styles.day]}>{day}</span>
    </span>
  );
}

/** One voice on a page: who speaks, in its own words, and a line that says what a press opens. The rows stand in a plain `List`. */
export function Voice({
  who,
  path,
  look = "body",
  source,
  children,
}: {
  /** The manager, the other side, or the date on which a sign can be checked; null for a sign without a date. */
  who: "manager" | "bear" | { date: string } | null;
  path: string;
  /** `lead` is for the voice that the page is about. */
  look?: "lead" | "body";
  source: ReactNode;
  children: ReactNode;
}) {
  return (
    <PathRow
      path={path}
      leading={
        <span css={styles.slot}>
          {who === null ? null : typeof who === "string" ? (
            <Portrait of={who} width={3} />
          ) : (
            <DateTile date={who.date} />
          )}
        </span>
      }
      detail={source}
    >
      <span css={look === "lead" ? [typeRole.h2, styles.lead] : typeRole.body}>
        {children}
      </span>
    </PathRow>
  );
}
