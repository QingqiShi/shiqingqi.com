import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, font, layer, rhythm, space } from "@tuja/ui/tokens.stylex";
import type { StyleProp } from "@tuja/ui/types";
import {
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { clamp } from "#src/pet/clamp.ts";
import { FONT, textWidth } from "#src/pet/svg.ts";
import type { LensPlot, LensReading } from "#src/pet/types.ts";
import {
  createDayLens,
  type DayLensParts,
  FIGURE_FONT,
  type LensPainter,
  type LensPose,
} from "./create-day-lens.ts";
import { Record } from "./record.tsx";

/** The number of a day and the colours that it shows in. */
export type LensFigure = {
  text: string;
  ink: StyleProp;
};

type DayLensProps<Plot extends LensPlot> = {
  title: string;
  /** A note at the end of the title. */
  aside?: string;
  /** What the whole chart shows, for a screen reader. */
  summary: string;
  plot: Plot;
  height: number;
  readings: readonly LensReading[];
  /** The days that show their number while this one is picked. On the others it would be too small to read. */
  numberedDays: (picked: number) => readonly number[];
  inkOf: (index: number) => StyleProp;
  /** The drop that hangs over the finger while it holds a day. */
  dropOf: (index: number) => LensFigure & { fill: StyleProp };
  /** Must stay the same function, because a new one starts the lens again. */
  createPainter: (marks: SVGGElement) => LensPainter<Plot>;
  /** The words of the chart, which step back while the lens is open. */
  labels: ReactNode;
  /** The marks, which the painter moves. */
  children: ReactNode;
};

/**
 * A record with one small mark for each day. A finger picks a day and grows
 * the marks around it, so that its number can be read. A mouse or the arrow
 * keys pick a day, and the label says its number. `createDayLens` does the
 * moving, and the painter moves the marks.
 */
export function DayLens<Plot extends LensPlot>({
  title,
  aside,
  summary,
  plot,
  height,
  readings,
  numberedDays,
  inkOf,
  dropOf,
  createPainter,
  labels,
  children,
}: DayLensProps<Plot>) {
  // The day and not its place stays picked when midnight or another range moves the chart.
  const [pickedDay, setPickedDay] = useState<number | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  // Outlives the lens, so that the label keeps its words while it fades out.
  const [lastPose, setLastPose] = useState<LensPose>("pointed");
  const haloId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const labelsRef = useRef<SVGGElement>(null);
  const haloRef = useRef<SVGEllipseElement>(null);
  const marksRef = useRef<SVGGElement>(null);
  const figuresRef = useRef<SVGGElement>(null);
  const dropRef = useRef<SVGGElement>(null);
  const dropRimRef = useRef<SVGPathElement>(null);
  const dropBodyRef = useRef<SVGPathElement>(null);
  const dropFigureRef = useRef<SVGTextElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<ReturnType<typeof createDayLens<Plot>>>(null);

  const last = plot.count - 1;
  const picked =
    pickedDay === null ? null : clamp(pickedDay - plot.start, 0, last);
  const reading = picked === null ? null : readings[picked];
  const isGrown = lastPose !== "pointed";
  // The grown marks show the number, so the label over them leaves it out.
  const words = [isGrown ? "" : reading?.said, reading?.note].filter(Boolean);
  const drop = picked === null ? null : dropOf(picked);
  const numbered =
    picked === null
      ? []
      : numberedDays(picked).filter((index) => index >= 0 && index <= last);

  useLayoutEffect(() => {
    const parts = {
      root: rootRef.current,
      svg: svgRef.current,
      labels: labelsRef.current,
      halo: haloRef.current,
      figures: figuresRef.current,
      drop: dropRef.current,
      dropRim: dropRimRef.current,
      dropBody: dropBodyRef.current,
      dropFigure: dropFigureRef.current,
      label: labelRef.current,
    };
    if (!isMounted(parts) || marksRef.current === null) return;
    const created = createDayLens(parts, createPainter(marksRef.current), {
      onPick: setPickedDay,
      onPose: (pose) => {
        setIsOpen(pose !== null);
        if (pose !== null) setLastPose(pose);
      },
    });
    lensRef.current = created;
    return () => {
      lensRef.current = null;
      created.destroy();
    };
  }, [createPainter]);

  useLayoutEffect(() => {
    lensRef.current?.show({
      plot,
      picked,
      figures: numbered.map((index) => ({
        index,
        em: figureWidth(readings[index].figure ?? ""),
      })),
      dropEm: figureWidth(drop?.text ?? ""),
    });
  });

  return (
    <Record title={title} aside={aside} isAsideHidden={isOpen && isGrown}>
      <div css={a11y.srOnly}>{summary}</div>
      <div
        ref={rootRef}
        role="slider"
        tabIndex={0}
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={picked ?? last}
        aria-valuetext={(reading ?? readings[last]).spoken}
        css={[a11y.focusRing, styles.root, isOpen && styles.open]}
      >
        <svg
          ref={svgRef}
          aria-hidden="true"
          viewBox={`0 0 ${String(plot.width)} ${String(height)}`}
          fontFamily={FONT}
          css={styles.svg}
        >
          <defs>
            <radialGradient id={haloId}>
              <stop offset={0} css={styles.haloStop} />
              <stop offset={0.62} stopOpacity={0.96} css={styles.haloStop} />
              <stop offset={1} stopOpacity={0} css={styles.haloStop} />
            </radialGradient>
          </defs>
          <g ref={labelsRef}>{labels}</g>
          <ellipse
            ref={haloRef}
            rx={1}
            ry={1}
            fill={`url(#${haloId})`}
            css={styles.hidden}
          />
          <g ref={marksRef}>{children}</g>
          <g ref={figuresRef} css={styles.hidden}>
            {numbered.map((index) => (
              <text
                key={index}
                dy="0.36em"
                fontSize={FIGURE_FONT}
                css={[typeModifier.numeric, styles.figure, inkOf(index)]}
              >
                {readings[index].figure}
              </text>
            ))}
          </g>
          <g ref={dropRef} css={styles.hidden}>
            <path ref={dropRimRef} css={styles.dropRim} />
            <path ref={dropBodyRef} css={drop?.fill} />
            <text
              ref={dropFigureRef}
              dy="0.36em"
              fontSize={FIGURE_FONT}
              css={[typeModifier.numeric, styles.figure, drop?.ink]}
            >
              {drop?.text}
            </text>
          </g>
        </svg>
        <div
          ref={labelRef}
          aria-hidden="true"
          css={[
            typeRole.caption,
            typeModifier.numeric,
            corner.radius_2,
            styles.hidden,
            styles.label,
          ]}
        >
          {reading === null ? null : (
            <>
              {reading.date}
              {words.map((word, i) => (
                <span key={i} css={i === 0 && styles.figureWords}>
                  {word}
                </span>
              ))}
            </>
          )}
        </div>
      </div>
    </Record>
  );
}

/** The width of a number at a font size of 1. Its digits are all as wide as a 0. */
const figureWidth = (figure: string) =>
  textWidth(figure.replace(/\d/g, "0"), 1);

type MaybeParts = {
  [Part in keyof DayLensParts]: DayLensParts[Part] | null;
};

function isMounted(parts: MaybeParts): parts is DayLensParts {
  return Object.values(parts).every((part) => part !== null);
}

const styles = stylex.create({
  root: {
    position: "relative",
    borderRadius: border.radius_1,
    cornerShape: "squircle",
    touchAction: "pan-y",
    userSelect: "none",
    WebkitTapHighlightColor: "transparent",
  },
  // The grown marks and the drop reach over the records above and below.
  open: {
    zIndex: layer.content,
  },
  svg: {
    display: "block",
    position: "relative",
    inlineSize: "100%",
    overflow: "visible",
  },
  hidden: {
    opacity: 0,
  },
  haloStop: { stopColor: color.background },
  figure: {
    fontWeight: font.weight_6,
    textAnchor: "middle",
    pointerEvents: "none",
  },
  dropRim: {
    fill: color.background,
    stroke: color.background,
    strokeWidth: 6,
    strokeLinejoin: "round",
  },
  label: {
    position: "absolute",
    insetBlockStart: 0,
    insetInlineStart: 0,
    display: "flex",
    gap: rhythm.inline,
    paddingBlock: space._0,
    paddingInline: space._2,
    color: color.background,
    backgroundColor: color.foreground,
    whiteSpace: "nowrap",
    pointerEvents: "none",
  },
  figureWords: {
    fontWeight: font.weight_6,
  },
});
