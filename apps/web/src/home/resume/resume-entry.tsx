"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/ssr/CaretDown";
import * as stylex from "@stylexjs/stylex";
import { breakpoints } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { useDisclosure } from "@tuja/ui/hooks/use-disclosure";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { animate, transition } from "@tuja/ui/primitives/motion.stylex";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { font, rhythm, space } from "@tuja/ui/tokens.stylex";
import { useRef, type ReactNode, type Ref } from "react";
import { timelineTokens } from "./resume.stylex.ts";
import { RulerPause } from "./ruler-pause.tsx";
import type { Entry } from "./types.ts";

interface ResumeEntryProps extends Pick<
  Entry,
  "id" | "place" | "roles" | "work"
> {
  duration: string;
  /** Its height on the ruler. */
  months: number;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean, entry: HTMLElement) => void;
  nameRef: Ref<HTMLSpanElement>;
  durationRef: Ref<HTMLSpanElement>;
  ruler: ReactNode;
}

/**
 * One place on the ruler, with what I did there behind a press. It is not a
 * `Disclosure`, because opening one closes another and can scroll the page,
 * which `useEntryMotion` plays as one motion.
 */
export function ResumeEntry({
  place,
  roles,
  work,
  duration,
  months,
  isOpen,
  onOpenChange,
  nameRef,
  durationRef,
  ruler,
}: ResumeEntryProps) {
  const entryRef = useRef<HTMLElement>(null);
  const { triggerProps, panelProps } = useDisclosure({
    open: isOpen,
    onOpenChange: (next) => {
      if (entryRef.current) onOpenChange(next, entryRef.current);
    },
  });
  return (
    <FlowBlock
      ref={entryRef}
      css={[stylex.defaultMarker(), styles.entry, styles.weight(months)]}
    >
      <div css={styles.ruler}>
        {ruler}
        <RulerPause isShown={isOpen} />
      </div>
      <div css={styles.row}>
        <button
          {...triggerProps}
          css={[
            buttonReset.base,
            a11y.focusRingInset,
            corner.radius_2,
            typeRole.fluidH2,
            styles.summary,
          ]}
        >
          <span ref={nameRef} css={styles.place}>
            {place}
          </span>
          <span css={a11y.srOnly}>{duration}</span>
          <span
            ref={durationRef}
            aria-hidden="true"
            css={[typeRole.label, typeModifier.numeric, styles.duration]}
            data-full={duration}
          >
            {duration}
          </span>
          <CaretDownIcon
            weight="bold"
            aria-hidden="true"
            {...stylex.props(
              typeRole.label,
              transition.transform,
              styles.caret,
              isOpen && styles.caretOpen,
            )}
          />
        </button>
        <div {...panelProps}>
          <div css={[animate.fadeIn, styles.detail]}>
            {roles.map((role) => (
              <p key={role.title} css={[typeRole.body, styles.role]}>
                <span>{role.title}</span>
                <span css={styles.dates}>{role.dates}</span>
              </p>
            ))}
            {work.map(({ team, points }) => (
              <div key={points[0]} css={styles.team}>
                {team && (
                  <h4 css={[typeRole.bodySmall, styles.teamName]}>{team}</h4>
                )}
                <ul css={[typeRole.bodySmall, styles.points]}>
                  {points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </FlowBlock>
  );
}

const styles = stylex.create({
  entry: {
    position: "relative",
    zIndex: 0,
    display: "grid",
    gridTemplateColumns: {
      default: "3rem minmax(0, 1fr)",
      [breakpoints.md]: "4.5rem minmax(0, 1fr)",
    },
    columnGap: rhythm.item,
  },
  weight: (months: number) => ({
    minBlockSize: `calc(${timelineTokens.month} * ${String(months)})`,
  }),
  ruler: {
    display: "flex",
    flexDirection: "column",
  },
  // One year is less than the padding of a row and the next.
  row: {
    minInlineSize: 0,
    marginBlockEnd: `calc(-1 * ${space._2})`,
  },
  summary: {
    // Room for the focus ring beside the name.
    paddingInlineStart: space._2,
    paddingBlock: space._1,
    display: "flex",
    alignItems: "center",
    gap: rhythm.inline,
    inlineSize: "100%",
    color: color.foreground,
    textAlign: "start",
  },
  place: {
    flexGrow: 1,
    minInlineSize: 0,
    fontWeight: font.weight_6,
  },
  duration: {
    // A very narrow phone needs the room for the names.
    display: { default: "grid", "@media (max-width: 359px)": "none" },
    justifyItems: "end",
    flexShrink: 0,
    paddingInlineStart: space._2,
    // It counts up while the light runs. The full text holds the width, or the
    // name beside it would break anew.
    "::after": {
      content: "attr(data-full)",
      blockSize: 0,
      overflow: "hidden",
      visibility: "hidden",
    },
    color: color.mutedForeground,
  },
  caret: {
    flexShrink: 0,
    color: color.mutedForeground,
  },
  caretOpen: {
    transform: "rotate(180deg)",
  },
  detail: {
    display: "grid",
    paddingInlineStart: space._2,
    rowGap: rhythm.tight,
    maxInlineSize: "40rem",
    paddingBlockEnd: space._6,
  },
  role: {
    display: "flex",
    flexDirection: { default: "column", [breakpoints.md]: "row" },
    columnGap: rhythm.item,
    margin: 0,
  },
  dates: {
    color: color.mutedForeground,
  },
  team: {
    display: "grid",
    rowGap: rhythm.inline,
    paddingBlockStart: space._2,
  },
  teamName: {
    margin: 0,
    fontWeight: font.weight_6,
  },
  points: {
    display: "grid",
    rowGap: rhythm.tight,
    margin: 0,
    padding: 0,
    listStyle: "none",
    color: color.mutedForeground,
    textWrap: { default: "pretty", ":lang(zh)": "wrap" },
  },
});
