"use client";

import { ArrowUpRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowUpRight";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { RouterLink } from "@tuja/next-links/router-link";
import { color } from "@tuja/ui/color.stylex";
import { Button } from "@tuja/ui/components/button";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { absoluteFill } from "@tuja/ui/primitives/layout.stylex";
import { transition } from "@tuja/ui/primitives/motion.stylex";
import { pageGutter } from "@tuja/ui/primitives/page-column.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, font, rhythm, shadow, space } from "@tuja/ui/tokens.stylex";
import { useEffect, useRef } from "react";
import { ProjectRecording } from "./project-recording.tsx";
import {
  cardTokens,
  wheelLayout,
  wheelTokens,
} from "./project-wheel.stylex.ts";
import { TurnButton } from "./turn-button.tsx";
import { useCardMotion } from "./use-card-motion.ts";
import type { useProjects } from "./use-projects.ts";

interface ProjectCardProps {
  project: ReturnType<typeof useProjects>[number];
  /** The project is under the index mark. */
  isShown: boolean;
  /** The wheel rests on the project. */
  isCurrent: boolean;
  isTurned: boolean;
  onTurn: () => void;
  onControl: () => void;
  onEnded: () => void;
}

/** A project in the middle of the wheel: its recording, and its details on the back. */
export function ProjectCard({
  project: { id, icon: Icon, tone, name, line, details, href },
  isShown,
  isCurrent,
  isTurned,
  onTurn,
  onControl,
  onEnded,
}: ProjectCardProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const frontRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLDivElement>(null);
  const toBackRef = useRef<HTMLButtonElement>(null);
  const toFrontRef = useRef<HTMLButtonElement>(null);
  const isFocusToMoveRef = useRef(false);
  useCardMotion(
    { stage: stageRef, card: cardRef, front: frontRef, back: backRef },
    { isShown, isTurned, onTurn },
  );

  useEffect(() => {
    if (!isFocusToMoveRef.current) return;
    isFocusToMoveRef.current = false;
    const button = isTurned ? toFrontRef.current : toBackRef.current;
    let frame = 0;
    // A side takes the focus only once it faces the visitor.
    const moveFocus = () => {
      button?.focus({ preventScroll: true });
      if (button && document.activeElement !== button) {
        frame = requestAnimationFrame(moveFocus);
      }
    };
    moveFocus();
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [isTurned]);

  const turnFromButton = () => {
    isFocusToMoveRef.current = true;
    onTurn();
  };
  const text = details.map((detail) => (
    <p key={detail} css={[typeRole.bodySmall, styles.detail]}>
      {detail}
    </p>
  ));

  return (
    <article css={[styles.project, !isShown && styles.hidden]}>
      <div ref={stageRef} data-wheel-still="" css={styles.stage}>
        <div ref={cardRef} css={styles.card}>
          <div ref={frontRef} inert={isTurned} css={styles.side}>
            <ProjectRecording
              project={id}
              isCurrent={isCurrent}
              isCovered={isTurned}
              cornerControl={
                <TurnButton
                  ref={toBackRef}
                  name={name}
                  onClick={turnFromButton}
                >
                  {t({ en: "Details", zh: "详情" })}
                </TurnButton>
              }
              onControl={onControl}
              onEnded={onEnded}
            />
          </div>
          <div
            ref={backRef}
            inert={!isTurned}
            css={[absoluteFill.all, corner.radius_4, styles.side, styles.back]}
          >
            <div css={styles.backScroll}>
              <Icon
                weight="fill"
                aria-hidden="true"
                {...stylex.props(tone, styles.icon)}
              />
              <div css={styles.backText}>
                <div css={styles.details}>{text}</div>
              </div>
            </div>
            <TurnButton ref={toFrontRef} name={name} onClick={turnFromButton}>
              {t({ en: "Video", zh: "录屏" })}
            </TurnButton>
          </div>
        </div>
      </div>
      <div css={styles.words}>
        <div
          css={[transition.opacity, styles.text, isTurned && styles.textTurned]}
        >
          <h3 css={[typeRole.h2, styles.name]}>{name}</h3>
          <p css={[typeRole.bodySmall, styles.line]}>{line}</p>
        </div>
        <div
          css={[
            transition.opacity,
            styles.besideText,
            isTurned && styles.besideTextTurned,
          ]}
        >
          {text}
        </div>
        <Button
          href={href}
          target={href.startsWith("https") ? "_blank" : undefined}
          linkComponent={RouterLink}
          icon={<ArrowUpRightIcon weight="bold" />}
          css={styles.open}
        >
          {t({ en: "Open", zh: "打开" })}
          <span css={a11y.srOnly}> {name}</span>
        </Button>
      </div>
    </article>
  );
}

/** A small phone, where the back of the card has room for the text alone. */
const SMALL =
  "@media (max-width: 389px), (min-height: 481px) and (max-height: 640px)";

/** A screen on which the card has room for larger text. */
const ROOMY = "@media (min-width: 600px) and (min-height: 800px)";

/** The words beside the wheel. */
const COLUMN_START = "calc(100% + 48px)";
const COLUMN_WIDTH = `min(20rem, 100vw - ${wheelTokens.radius} * 2 - 76px - ${pageGutter.inlineStart} - ${pageGutter.inlineEnd})`;

const styles = stylex.create({
  project: {
    gridArea: "1 / 1",
    display: "grid",
    justifyItems: "center",
    rowGap: rhythm.item,
    pointerEvents: "auto",
  },
  hidden: {
    visibility: "hidden",
  },
  stage: {
    inlineSize: cardTokens.width,
    perspective: "1100px",
    cursor: "pointer",
  },
  card: {
    position: "relative",
    transformStyle: "preserve-3d",
    willChange: "transform",
  },
  side: {
    backfaceVisibility: "hidden",
  },
  back: {
    visibility: "hidden",
    transform: "rotateY(180deg)",
    backgroundColor: color.card,
    boxShadow: `${shadow._5}, inset 0 0 0 ${border.size_1} ${color.border}`,
    cursor: "default",
  },
  backScroll: {
    boxSizing: "border-box",
    blockSize: "100%",
    display: "grid",
    gridTemplateRows: {
      default: "auto minmax(0, 1fr)",
      [wheelLayout.BESIDE]: "1fr",
    },
    justifyItems: {
      default: "start",
      [wheelLayout.BESIDE]: "center",
    },
    alignItems: { default: null, [wheelLayout.BESIDE]: "center" },
  },
  icon: {
    display: "block",
    boxSizing: "content-box",
    padding: space._3,
    inlineSize: { default: "1.75rem", [wheelLayout.BESIDE]: "3.5rem" },
    blockSize: { default: "1.75rem", [wheelLayout.BESIDE]: "3.5rem" },
  },
  // The text can be longer than the card, and fades where it goes on.
  backText: {
    boxSizing: "border-box",
    display: { default: "flex", [wheelLayout.BESIDE]: "none" },
    blockSize: "100%",
    overflowY: "auto",
    // A scroller does not take this from the wheel. A sideways finger turns the card.
    touchAction: "pan-y",
    padding: `${space._2} ${space._4} ${space._5}`,
    maskImage:
      "linear-gradient(transparent, black 8px, black calc(100% - 24px), transparent)",
  },
  // At the foot of the card, and from its top where the text is longer.
  details: {
    marginBlock: "auto 0",
    display: "grid",
    rowGap: rhythm.tight,
  },
  detail: {
    [font.uiBodySmall]: {
      default: null,
      [SMALL]: "0.8125rem",
      [ROOMY]: "1rem",
    },
    margin: 0,
    textWrap: { default: "pretty", ":lang(zh)": "wrap" },
  },
  words: {
    display: { default: "grid", [wheelLayout.BESIDE]: "contents" },
    justifyItems: "center",
    rowGap: rhythm.item,
  },
  text: {
    position: { default: "static", [wheelLayout.BESIDE]: "absolute" },
    insetBlock: { default: null, [wheelLayout.BESIDE]: "44px 52px" },
    insetInlineStart: { default: null, [wheelLayout.BESIDE]: COLUMN_START },
    inlineSize: { default: null, [wheelLayout.BESIDE]: COLUMN_WIDTH },
    alignContent: { default: null, [wheelLayout.BESIDE]: "end" },
    display: "grid",
    justifyItems: { default: "center", [wheelLayout.BESIDE]: "start" },
    rowGap: rhythm.inline,
    textAlign: { default: "center", [wheelLayout.BESIDE]: "start" },
    textWrap: "balance",
  },
  textTurned: {
    opacity: { default: null, [wheelLayout.BESIDE]: 0 },
  },
  // The card is too small for the details here, so they stand in the column.
  besideText: {
    display: { default: "none", [wheelLayout.BESIDE]: "grid" },
    visibility: "hidden",
    opacity: 0,
    position: "absolute",
    insetBlock: "68px 52px",
    insetInlineStart: COLUMN_START,
    boxSizing: "border-box",
    inlineSize: COLUMN_WIDTH,
    alignContent: "start",
    rowGap: rhythm.tight,
    paddingBlock: `16px ${space._5}`,
    overflowY: "auto",
    maskImage:
      "linear-gradient(transparent, black 16px, black 80%, transparent)",
  },
  besideTextTurned: {
    visibility: "inherit",
    opacity: 1,
  },
  name: {
    margin: 0,
  },
  line: {
    margin: 0,
    color: color.mutedForeground,
  },
  open: {
    inlineSize: "max-content",
    position: { default: null, [wheelLayout.BESIDE]: "absolute" },
    insetBlockEnd: { default: null, [wheelLayout.BESIDE]: 0 },
    insetInlineStart: { default: null, [wheelLayout.BESIDE]: COLUMN_START },
  },
});
