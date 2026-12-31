import { type BarsPlot, barsPlot } from "./bars-plot.ts";
import type { mergeTotals } from "./calendar.ts";
import { fillTemplate } from "./fill-template.ts";
import { formatLines, withCommas } from "./format-tokens.ts";
import { LABEL_SIZE } from "./heatmap-grid.ts";
import { dayNumber } from "./local-time.ts";
import { readingOf } from "./reading-of.ts";
import { svg, textWidth } from "./svg.ts";
import type { LensReading } from "./types.ts";
import type { PetCopy, PetMergeDay } from "./types.ts";

export const MERGES_HEIGHT = 96;
/** The room over the bars for the key. */
const MERGES_TOP = 18;
/** The middle of the row of dots, one for each day with merges. */
export const DOT_Y = MERGES_HEIGHT - 6;
/** The line that the bars stand on. */
export const MERGES_BASE = MERGES_HEIGHT - 15;

/** The changed lines of each day as a bar, and its pull requests as a dot below. */
export type MergesPlot = BarsPlot & {
  /** The part of each bar, from its foot up, that is added lines. */
  addedHeights: readonly number[];
  /** The radius of each dot, or 0 on a day without merges. */
  dots: readonly number[];
};

/** The height of a bar follows the square root of its lines, so that one large day does not flatten the rest. */
export function mergesPlot(
  width: number,
  days: readonly PetMergeDay[],
): MergesPlot {
  const lines = days.map((d) => d.additions + d.deletions);
  const peak = Math.sqrt(Math.max(0, ...lines));
  const mostPrs = Math.max(1, ...days.map((d) => d.prs));
  const pitch = width / days.length;
  const heights = lines.map((total) =>
    total === 0
      ? 0
      : Math.max(
          1.5,
          (Math.sqrt(total) * (MERGES_BASE - MERGES_TOP)) / Math.max(1, peak),
        ),
  );

  return {
    ...barsPlot({
      width,
      top: MERGES_TOP,
      bottom: MERGES_HEIGHT,
      start: dayNumber(days[0].day),
      tops: heights.map((height) => MERGES_BASE - height),
    }),
    addedHeights: heights.map((height, i) =>
      lines[i] === 0 ? 0 : (height * days[i].additions) / lines[i],
    ),
    dots: days.map(({ prs }) =>
      prs === 0
        ? 0
        : Math.min(pitch * 0.42, 1.4 + 2.6 * Math.sqrt(prs / mostPrs)),
    ),
  };
}

/** The outline of the part of a bar between two heights. The top of the bar is rounded where it is wide enough. */
export function barSegment(
  { barWidth, pitch, tops }: MergesPlot,
  index: number,
  from: number,
  to: number,
) {
  const x = (index + 0.5) * pitch - barWidth / 2;
  const corner = from === tops[index] && pitch > 4 && to - from >= 2 ? 1 : 0;

  return svg`M${x},${to}V${from + corner}q0,${-corner} ${corner},${-corner}h${barWidth - 2 * corner}q${corner},0 ${corner},${corner}V${to}Z`;
}

export function mergeReadings(
  days: readonly PetMergeDay[],
  copy: PetCopy,
): LensReading[] {
  return days.map(({ day, prs, additions, deletions }) =>
    readingOf(
      dayNumber(day),
      prs === 0
        ? { figure: null, note: copy.merges.none, said: "" }
        : {
            figure: String(prs),
            note: `+${withCommas(additions)} −${withCommas(deletions)}`,
            said: fillTemplate(copy.merges.count, { n: prs }),
          },
      copy,
    ),
  );
}

/** The key over the bars, with the totals, and what today brought at the other end where it fits. */
export function mergesKey(
  width: number,
  totals: ReturnType<typeof mergeTotals>,
  today: PetMergeDay,
  copy: PetCopy,
) {
  let end = 0;
  const entries = [
    {
      kind: "added" as const,
      label: copy.merges.added,
      value: ` +${formatLines(totals.additions)}`,
    },
    {
      kind: "removed" as const,
      label: copy.merges.deleted,
      value: ` −${formatLines(totals.deletions)}`,
    },
    { kind: "prs" as const, label: copy.merges.prs, value: "" },
  ].map((entry) => {
    const x = end;
    end += 23 + textWidth(entry.label + entry.value, LABEL_SIZE);

    return { ...entry, x };
  });
  const count = {
    kind: "prs" as const,
    text: fillTemplate(copy.merges.today, { n: today.prs }),
  };
  const lines = [
    { kind: "added" as const, text: ` +${formatLines(today.additions)}` },
    { kind: "removed" as const, text: ` −${formatLines(today.deletions)}` },
  ];
  const choices =
    today.prs === 0
      ? [[{ kind: "none" as const, text: copy.merges.noneToday }]]
      : [[count, ...lines], [count]];
  const room = width - (end - 10) - 12;

  return {
    entries,
    today:
      choices.find(
        (parts) =>
          textWidth(parts.map(({ text }) => text).join(""), LABEL_SIZE) <= room,
      ) ?? [],
  };
}
