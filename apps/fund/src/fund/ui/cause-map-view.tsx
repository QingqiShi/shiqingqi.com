"use client";

import { CaretRightIcon } from "@phosphor-icons/react/dist/ssr/CaretRight";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { breakpoints } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { Text } from "@tuja/ui/components/text";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { flex } from "@tuja/ui/primitives/flex.stylex";
import { transition } from "@tuja/ui/primitives/motion.stylex";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";
import { cluster, row, stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, font, rhythm, space } from "@tuja/ui/tokens.stylex";
import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { TeamTextSwap } from "#src/translation/team-text.tsx";
import { useTeamText, useTeamTexts } from "#src/translation/use-team-texts.ts";
import {
  CONCLUSION,
  type ReasoningLink,
  type ReasoningStep,
} from "../decisions/decisions-schema.ts";
import type { MapLayout } from "./lay-out-map.ts";
import { isWeakestStep, linksOfStep, type ShownMap } from "./links-of-step.ts";
import { cellFill, cellPlace, markFill } from "./map-cell.stylex.ts";
import { MapGrid } from "./map-grid.tsx";
import { MapStepSheet } from "./map-step-sheet.tsx";
import { useAreaText } from "./use-area-text.ts";
import type { ReasoningWords } from "./use-reasoning-words.ts";

/** A word with more letters than this does not fit across a step on a phone, at the size of the others. */
const LONG_WORD = 12;

const styles = stylex.create({
  cell: {
    boxSizing: "border-box",
    minInlineSize: 0,
    minBlockSize: "3.5rem",
    justifyContent: "center",
    paddingBlock: space._1,
    paddingInline: { default: "0.4375rem", [breakpoints.md]: space._2 },
    textAlign: "start",
    overflowWrap: "break-word",
    hyphens: "auto",
  },
  traced: { boxShadow: `0 0 0 2px ${color.foreground}` },
  faded: { opacity: 0.28 },
  // On a phone, a step is a third of the screen wide.
  area: {
    [font.uiCaption]: { default: "0.6875rem", [breakpoints.md]: "0.75rem" },
  },
  areaText: { flexGrow: 1, minInlineSize: 0 },
  label: {
    textWrap: "balance",
    [font.uiControlCaption]: {
      default: "0.8125rem",
      [breakpoints.md]: "0.875rem",
    },
    fontWeight: font.weight_6,
    letterSpacing: font.trackingSnug,
    color: color.foreground,
    hyphens: "manual",
  },
  longWord: {
    [font.uiControlCaption]: {
      default: "0.71875rem",
      [breakpoints.md]: "0.875rem",
    },
  },
  conclusion: {
    paddingBlock: space._3,
    paddingInline: space._3,
    color: color.primaryForeground,
    backgroundColor: color.primary,
  },
  conclusionName: {
    color: `color-mix(in srgb, ${color.primaryForeground} 68%, ${color.primary})`,
  },
  instead: {
    paddingBlock: space._3,
    paddingInline: space._3,
    color: color.foreground,
    backgroundColor: color.background,
    borderWidth: border.size_2,
    borderStyle: "dashed",
    borderColor: color.foreground,
  },
  insteadName: { color: color.mutedForeground },
  // Safari on iOS sends a click only from what looks like something to press.
  clears: { cursor: "pointer" },
  mark: { inlineSize: "0.75rem", blockSize: "0.75rem", flexShrink: 0 },
  legend: { margin: 0, padding: 0, listStyle: "none", rowGap: rhythm.inline },
});

function hasLongWord(text: string): boolean {
  return text.split(/[\s\-–/]+/).some((word) => word.length > LONG_WORD);
}

function MapCell({
  ref,
  step,
  place: [rowIndex, column],
  isAlone,
  isWeakest,
  state,
  words,
  leadsTo,
  onPress,
}: {
  ref: Ref<HTMLButtonElement>;
  step: ReasoningStep;
  place: [row: number, column: number];
  /** The map has one column, so the step is as wide as the map. */
  isAlone: boolean;
  isWeakest: boolean;
  state: "rest" | "traced" | "faded";
  words: ReasoningWords;
  /** For a screen reader, which does not see the lines. */
  leadsTo: string;
  onPress: () => void;
}) {
  const label = useTeamText(step.label);
  const area = useAreaText(step);
  const push = step.push ?? "mixed";
  return (
    <button
      ref={ref}
      type="button"
      aria-haspopup="dialog"
      onClick={onPress}
      css={[
        buttonReset.base,
        corner.radius_3,
        flex.col,
        transition.all,
        styles.cell,
        cellPlace.at(String(2 * rowIndex + 1), String(column + 1)),
        isWeakest ? cellFill.weakest : cellFill[push],
        state === "traced" && styles.traced,
        state === "faded" && styles.faded,
      ]}
    >
      <span css={[typeRole.caption, row.inline, styles.area]}>
        <span css={styles.areaText}>
          {area === null ? words.kind[step.kind] : <TeamTextSwap {...area} />}
        </span>
        {step.view === null ? null : (
          <CaretRightIcon weight="bold" aria-hidden />
        )}
      </span>
      <span
        css={[
          isAlone ? typeRole.label : typeRole.controlCaption,
          styles.label,
          !isAlone && hasLongWord(label.text) && styles.longWord,
        ]}
      >
        <TeamTextSwap {...label} />
      </span>
      <span css={a11y.srOnly}>
        {[
          "",
          isWeakest ? words.weakest : null,
          step.push === null ? null : words.push[step.push],
          leadsTo,
        ]
          .filter((part) => part !== null)
          .join(". ")}
      </span>
    </button>
  );
}

function Legend({
  reasoning,
  words,
}: {
  reasoning: ShownMap;
  words: ReasoningWords;
}) {
  const pushes = new Set(
    reasoning.steps
      .filter(({ id }) => !isWeakestStep(reasoning, id))
      .map(({ push }) => push),
  );
  const marks = [
    ...(["up", "down", "mixed"] as const)
      .filter((push) => pushes.has(push))
      .map((push) => ({ fill: push, name: words.push[push] })),
    ...(reasoning.weakest === null
      ? []
      : [
          {
            fill:
              reasoning.weakest.from === null
                ? ("weakest" as const)
                : ("weakestLink" as const),
            name: words.weakest,
          },
        ]),
  ];
  return (
    <ul css={[cluster.item, styles.legend]}>
      {marks.map(({ fill, name }) => (
        <li key={fill} css={row.inline}>
          <span
            aria-hidden
            css={[corner.radius_1, styles.mark, markFill[fill]]}
          />
          <Text as="span" look="bodySmall" tone="muted">
            {name}
          </Text>
        </li>
      ))}
    </ul>
  );
}

/** The step whose causes and effects stand out on the map. It stays after its sheet closes, because the sheet covers most of the map on a phone, until a press beside the steps or Escape. */
function useTraced() {
  const [traced, setTraced] = useState<{ id: string; isOpen: boolean } | null>(
    null,
  );
  const isLeft = traced !== null && !traced.isOpen;
  useEffect(() => {
    if (!isLeft) return;
    const clear = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      setTraced(null);
    };
    // The press that closes the sheet still travels to the document when this effect runs.
    const timer = setTimeout(() => {
      document.addEventListener("click", clear);
      document.addEventListener("keydown", clear);
    });
    return () => {
      clearTimeout(timer);
      document.removeEventListener("click", clear);
      document.removeEventListener("keydown", clear);
    };
  }, [isLeft]);
  return {
    traced: traced?.id ?? null,
    opened: traced?.isOpen === true ? traced.id : null,
    open: (id: string) => {
      setTraced({ id, isOpen: true });
    },
    close: () => {
      setTraced((now) => now && { ...now, isOpen: false });
    },
  };
}

/** A map of cause and effect: a press on a step shows what it causes and what causes it, and opens it in full. */
export function CauseMapView({
  map,
  layout,
  words,
  line,
  isHypothetical = false,
  title,
  children,
}: {
  map: ShownMap;
  layout: MapLayout;
  words: ReasoningWords;
  /** The ids of the steps that stand out with the links between them while no step is pressed; null for all. */
  line: readonly string[] | null;
  /** The map shows what has not happened. */
  isHypothetical?: boolean;
  /** What the map ends in. */
  title: ReactNode;
  /** What stands between the map and what its colours mean. */
  children?: ReactNode;
}) {
  const { traced, opened, open, close } = useTraced();
  const cellsRef = useRef(new Map<string, HTMLButtonElement>());
  const lastPressedRef = useRef<string | null>(null);
  useEffect(() => {
    // The sheet gives focus back to the cell that opened it, but the reader may have walked on to another.
    if (traced !== null && opened === null) {
      cellsRef.current.get(traced)?.focus({ preventScroll: true });
    }
  }, [traced, opened]);
  const { steps, links, weakest } = map;
  const labels = useTeamTexts(steps.map(({ label }) => label));
  const labelOf = new Map(
    steps.map(({ id }, index) => [id, labels[index].text]),
  );
  const leadsTo = t({ en: "Leads to: {steps}", zh: "导致：{steps}" });
  const comma = t({ en: "; ", zh: "；" });
  const stepOf = new Map(steps.map((step) => [step.id, step]));
  const isOnLine = (id: string) =>
    id === CONCLUSION || line === null || line.includes(id);
  const isLitLink = ({ from, to }: Pick<ReasoningLink, "from" | "to">) =>
    traced === null
      ? isOnLine(from) && isOnLine(to)
      : from === traced || to === traced;
  const isFaded = (id: string) =>
    traced === null
      ? !isOnLine(id)
      : id !== traced &&
        !links.some(
          (link) => isLitLink(link) && (link.from === id || link.to === id),
        );
  const press = (id: string) => {
    lastPressedRef.current = id;
    open(id);
  };
  return (
    <div css={[stack.item, traced !== null && styles.clears]}>
      <MapGrid
        layout={layout}
        weakest={weakest}
        isLit={traced === null && line === null ? null : isLitLink}
      >
        {layout.rows.flatMap((ids, rowIndex) =>
          ids.map((id, column) => {
            const step = id === null ? undefined : stepOf.get(id);
            if (step === undefined) return null;
            return (
              <MapCell
                key={step.id}
                ref={(cell) => {
                  if (cell === null) cellsRef.current.delete(step.id);
                  else cellsRef.current.set(step.id, cell);
                }}
                step={step}
                place={[rowIndex, column]}
                isAlone={layout.columns === 1}
                isWeakest={isWeakestStep(map, step.id)}
                state={
                  traced === step.id
                    ? "traced"
                    : isFaded(step.id)
                      ? "faded"
                      : "rest"
                }
                words={words}
                leadsTo={leadsTo.replace(
                  "{steps}",
                  linksOfStep(map, step.id)
                    .effects.map(({ step: effect, isWeakest }) => {
                      const effectName =
                        effect === null
                          ? words.conclusion
                          : (labelOf.get(effect.id) ?? effect.label);
                      return isWeakest
                        ? `${effectName} (${words.weakest})`
                        : effectName;
                    })
                    .join(comma),
                )}
                onPress={() => {
                  press(step.id);
                }}
              />
            );
          }),
        )}
        <div
          css={[
            corner.radius_3,
            stack.tight,
            transition.opacity,
            isHypothetical ? styles.instead : styles.conclusion,
            cellPlace.conclusion(String(2 * layout.rows.length + 1)),
            isFaded(CONCLUSION) && styles.faded,
          ]}
        >
          <span
            css={[
              typeRole.caption,
              isHypothetical ? styles.insteadName : styles.conclusionName,
            ]}
          >
            {words.conclusion}
          </span>
          <span css={typeRole.h3}>{title}</span>
        </div>
      </MapGrid>
      {children}
      <Legend reasoning={map} words={words} />
      <MapStepSheet
        step={opened === null ? null : (stepOf.get(opened) ?? null)}
        reasoning={map}
        words={words}
        onOpen={press}
        onClose={close}
        liftFrom={() => {
          const id = lastPressedRef.current;
          return id === null ? null : (cellsRef.current.get(id) ?? null);
        }}
      />
    </div>
  );
}
