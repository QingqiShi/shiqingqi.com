"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { breakpoints } from "@tuja/ui/breakpoints.stylex";
import { pink } from "@tuja/ui/palette/pink.stylex";
import { purple } from "@tuja/ui/palette/purple.stylex";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { motionConstants } from "@tuja/ui/primitives/motion.stylex";
import { border, font } from "@tuja/ui/tokens.stylex";
import { useRef, useState, useSyncExternalStore } from "react";
import { homeTokens } from "../home-layout.stylex.ts";
import { currentMonth } from "./current-month.ts";
import { ResumeEntry } from "./resume-entry.tsx";
import { timelineTokens } from "./resume.stylex.ts";
import type { SpanElements } from "./run-passing-time.ts";
import { TimeRuler } from "./time-ruler.tsx";
import { useEntries } from "./use-entries.ts";
import { useEntryMotion } from "./use-entry-motion.ts";
import { usePassingTime } from "./use-passing-time.ts";

/** Months of the ruler that fade out before the first school and after now. */
const BEFORE = 36;
const AFTER = 12;

/**
 * Where I worked and studied, on one ruler of time. The height of each entry
 * is how long it lasted.
 */
export function Resume({ builtAt }: { builtAt: number }) {
  const [openId, setOpenId] = useState<string>();
  const moveWith = useEntryMotion(openId);
  const listRef = useRef<HTMLDivElement>(null);
  const lightRef = useRef<HTMLDivElement>(null);
  const trailRef = useRef<HTMLDivElement>(null);
  const litRef = useRef<SpanElements>({});
  const nameRef = useRef<SpanElements>({});
  const durationRef = useRef<SpanElements>({});
  // The page is built ahead, so its "now" is the day of the build.
  const now = useSyncExternalStore(
    () => () => undefined,
    currentMonth,
    () => builtAt,
  );

  const yearUnit = t({ en: "yr", zh: "年" });
  const monthUnit = t({ en: "mo", zh: "个月" });
  const formatMonths = (months: number) => {
    const years = Math.floor(months / 12);
    const rest = months % 12;
    return [
      years > 0 && `${String(years)} ${yearUnit}`,
      (rest > 0 || years === 0) && `${String(rest)} ${monthUnit}`,
    ]
      .filter(Boolean)
      .join(" ");
  };

  const { jobs, education } = useEntries();
  const groups = [
    { title: t({ en: "Work", zh: "工作" }), entries: jobs },
    { title: t({ en: "Education", zh: "教育" }), entries: education },
  ];

  const newestFirst = groups.flatMap(({ entries }) => entries);
  const spans = Object.fromEntries(
    newestFirst.map(({ id, from, to = now }, index) => [
      id,
      {
        from,
        // A course can end after the next job begins. The ruler has one line.
        until: index === 0 ? now : newestFirst[index - 1].from,
        to,
        months: Math.round(to - from),
      },
    ]),
  );
  const first = newestFirst[newestFirst.length - 1].from;
  const { openSpan } = usePassingTime(
    {
      root: listRef,
      light: lightRef,
      trail: trailRef,
      lit: litRef,
      names: nameRef,
      durations: durationRef,
    },
    spans,
    formatMonths,
  );

  return (
    <div css={[styles.root, styles.scale(now - first)]}>
      <div ref={listRef} css={styles.list}>
        <div css={[styles.beyond, styles.future]}>
          <TimeRuler from={Math.ceil(now)} to={Math.ceil(now) + AFTER} />
        </div>
        {groups.map(({ title, entries }) => (
          <section key={title}>
            <h3 css={a11y.srOnly}>{title}</h3>
            {entries.map(({ id, place, roles, work }) => {
              const { from, to, until, months } = spans[id];
              return (
                <ResumeEntry
                  key={id}
                  id={id}
                  place={place}
                  roles={roles}
                  work={work}
                  duration={formatMonths(months)}
                  months={until - from}
                  isOpen={openId === id}
                  onOpenChange={(isOpen, entry) => {
                    openSpan(id);
                    moveWith(entry, () => {
                      setOpenId(isOpen ? id : undefined);
                    });
                  }}
                  nameRef={(element) => {
                    nameRef.current[id] = element;
                  }}
                  durationRef={(element) => {
                    durationRef.current[id] = element;
                  }}
                  ruler={
                    <TimeRuler
                      from={from}
                      to={until}
                      spanTo={to}
                      endsNow={until === now}
                      isStrong={openId === id}
                      litRef={(element) => {
                        litRef.current[id] = element;
                      }}
                    />
                  }
                />
              );
            })}
          </section>
        ))}
        <div css={[styles.beyond, styles.past]}>
          <TimeRuler from={first - BEFORE} to={first} />
        </div>
        <div ref={trailRef} aria-hidden="true" css={styles.trail} />
        <div ref={lightRef} aria-hidden="true" css={styles.light} />
      </div>
    </div>
  );
}

/** Here a name needs smaller text to fit on two lines. */
const SMALL_PHONE = "@media (max-width: 389px)";
/** An open foldable: wide, with little height for the whole scale. */
const LOW = "@media (min-width: 768px) and (max-height: 700px)";

const beat = stylex.keyframes({
  "0%": { opacity: 1, scale: "1.5 1" },
  "60%": { opacity: 0.7, scale: "1 1" },
  "100%": { opacity: 0.7, scale: "1 1" },
});

const styles = stylex.create({
  root: {
    display: "grid",
    alignContent: "start",
    minBlockSize: homeTokens.screen,
    // The title and the controls of the page stand over the top.
    paddingBlockStart: {
      default: "7rem",
      [breakpoints.md]: "7.5rem",
      [LOW]: "6.5rem",
    },
    paddingBlockEnd: {
      default: "2.5rem",
      [breakpoints.md]: "3.5rem",
      [LOW]: "2rem",
    },
  },
  // The whole time from the first school to now fills the screen, so the height
  // of each entry is its share of it.
  scale: (months: number) => ({
    [timelineTokens.month]: {
      default: `max(2.6px, (${homeTokens.screen} - 9.5rem) / ${String(months)})`,
      [breakpoints.md]: `max(2.6px, (${homeTokens.screen} - 11rem) / ${String(months)})`,
      [LOW]: `max(2.6px, (${homeTokens.screen} - 8.5rem) / ${String(months)})`,
    },
  }),
  list: {
    position: "relative",
    // The bars carry the weight of each entry, so the names stay
    // quiet.
    [font.vpHeading2]: {
      default: "1rem",
      [SMALL_PHONE]: "max(0.8125rem, 3.8vw)",
      [breakpoints.md]: "1.25rem",
    },
    [font.uiBody]: { default: null, [SMALL_PHONE]: "0.875rem" },
    [font.uiBodySmall]: { default: null, [SMALL_PHONE]: "0.875rem" },
  },
  beyond: {
    position: "absolute",
    insetInlineStart: 0,
    inlineSize: { default: "3rem", [breakpoints.md]: "4.5rem" },
    pointerEvents: "none",
  },
  future: {
    insetBlockEnd: "100%",
    maskImage: "linear-gradient(transparent, black)",
  },
  past: {
    insetBlockStart: "100%",
    maskImage: "linear-gradient(black, transparent)",
  },
  light: {
    position: "absolute",
    insetBlockStart: "-1.5px",
    insetInlineStart: {
      default: "calc(3rem - 26px)",
      [breakpoints.md]: "calc(4.5rem - 26px)",
    },
    inlineSize: "26px",
    blockSize: "3px",
    borderRadius: border.radius_round,
    cornerShape: "round",
    transformOrigin: "right",
    backgroundColor: `color-mix(in oklch, ${pink._50}, ${purple._50})`,
    boxShadow: `0 0 10px 1px color-mix(in oklch, ${pink._50}, ${purple._50}), 0 0 28px 6px ${purple._60}`,
    animationName: { default: beat, [motionConstants.REDUCED_MOTION]: "none" },
    animationDuration: "1s",
    animationTimingFunction: "ease-out",
    animationIterationCount: "infinite",
  },
  trail: {
    position: "absolute",
    insetBlock: 0,
    insetInlineStart: {
      default: "calc(3rem + 6px)",
      [breakpoints.md]: "calc(4.5rem + 6px)",
    },
    inlineSize: "5px",
    borderRadius: border.radius_round,
    cornerShape: "round",
    transformOrigin: "top",
    scale: "1 0",
    backgroundImage: `linear-gradient(${pink._50}, ${purple._50} 45%, transparent)`,
    boxShadow: `0 0 18px 2px color-mix(in oklch, ${purple._60} 45%, transparent)`,
    pointerEvents: "none",
  },
});
