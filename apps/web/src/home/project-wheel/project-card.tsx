"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { RouterLink } from "@tuja/next-links/router-link";
import { color } from "@tuja/ui/color.stylex";
import { Button } from "@tuja/ui/components/button";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { easing, motionConstants } from "@tuja/ui/primitives/motion.stylex";
import { pageGutter } from "@tuja/ui/primitives/page-column.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, font, rhythm, shadow, space } from "@tuja/ui/tokens.stylex";
import { ProjectRecording } from "./project-recording.tsx";
import { wheelLayout, wheelTokens } from "./project-wheel.stylex.ts";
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
  return (
    <article css={[styles.project, !isShown && styles.hidden]}>
      <div css={styles.card}>
        <div
          inert={isTurned}
          css={[styles.side, styles.front, isTurned && styles.frontTurned]}
        >
          <ProjectRecording
            project={id}
            isCurrent={isCurrent}
            isCovered={isTurned}
            onControl={onControl}
            onEnded={onEnded}
          />
          <div css={[styles.text, isTurned && styles.textTurned]}>
            <h3 css={[typeRole.h2, styles.name]}>{name}</h3>
            <p css={[typeRole.bodySmall, styles.line]}>{line}</p>
          </div>
        </div>
        <div
          inert={!isTurned}
          css={[styles.side, styles.back, isTurned && styles.backTurned]}
        >
          <Icon
            weight="fill"
            aria-hidden="true"
            {...stylex.props(tone, styles.icon)}
          />
          <h3 css={[typeRole.h2, styles.name, styles.backName]}>{name}</h3>
          {details.map((detail) => (
            <p key={detail} css={[typeRole.body, styles.detail]}>
              {detail}
            </p>
          ))}
        </div>
      </div>
      <div css={styles.actions}>
        <Button onClick={onTurn}>
          <span css={styles.turn}>
            <span css={[styles.turnLabel, isTurned && styles.hidden]}>
              {t({ en: "Details", zh: "详情" })}
            </span>
            <span css={[styles.turnLabel, !isTurned && styles.hidden]}>
              {t({ en: "Video", zh: "录屏" })}
            </span>
          </span>
          <span css={a11y.srOnly}> {name}</span>
        </Button>
        <Button
          href={href}
          target={href.startsWith("https") ? "_blank" : undefined}
          linkComponent={RouterLink}
        >
          {t({ en: "Open", zh: "打开" })}
          <span css={a11y.srOnly}> {name}</span>
        </Button>
      </div>
    </article>
  );
}

/** How long the card takes to turn over. */
const TURN = "700ms";
/** After this long on the spring, the card stands edge on. */
const EDGE_ON = "91ms";
/** A small phone, where the back of the card has room for the text alone. */
const SMALL =
  "@media (max-width: 389px), (min-height: 481px) and (max-height: 640px)";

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
  card: {
    display: "grid",
    justifyItems: "center",
    perspective: { default: "1400px", [wheelLayout.BESIDE]: "none" },
  },
  side: {
    gridArea: "1 / 1",
    backfaceVisibility: "hidden",
    transitionProperty: {
      default: "transform, visibility",
      [motionConstants.REDUCED_MOTION]: "opacity",
    },
    transitionDuration: {
      default: `${TURN}, 0s`,
      [motionConstants.REDUCED_MOTION]: "200ms",
    },
    transitionDelay: {
      default: `0s, ${EDGE_ON}`,
      [motionConstants.REDUCED_MOTION]: "0s",
      [wheelLayout.BESIDE]: "0s",
    },
    transitionTimingFunction: {
      default: easing.spring,
      [motionConstants.REDUCED_MOTION]: easing.ease,
    },
  },
  front: {
    display: "grid",
    justifyItems: "center",
    alignContent: "start",
    rowGap: rhythm.tight,
  },
  frontTurned: {
    // Safari can show the far side of a card, mirrored, when it draws the card
    // without its GPU, whatever `backface-visibility` says.
    visibility: {
      default: "hidden",
      [motionConstants.REDUCED_MOTION]: "visible",
      [wheelLayout.BESIDE]: "visible",
    },
    transform: {
      default: "rotateY(-180deg)",
      [motionConstants.REDUCED_MOTION]: "none",
      [wheelLayout.BESIDE]: "none",
    },
    opacity: {
      default: null,
      [motionConstants.REDUCED_MOTION]: 0,
      [wheelLayout.BESIDE]: 1,
    },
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
  name: {
    margin: 0,
  },
  line: {
    margin: 0,
    color: color.mutedForeground,
  },
  back: {
    visibility: {
      default: "hidden",
      [motionConstants.REDUCED_MOTION]: "visible",
      [wheelLayout.BESIDE]: "visible",
    },
    boxSizing: "border-box",
    borderRadius: { default: border.radius_4, [wheelLayout.BESIDE]: 0 },
    cornerShape: "squircle",
    position: { default: "static", [wheelLayout.BESIDE]: "absolute" },
    insetBlock: { default: null, [wheelLayout.BESIDE]: "68px 52px" },
    insetInlineStart: { default: null, [wheelLayout.BESIDE]: COLUMN_START },
    display: "grid",
    alignContent: {
      default: "safe center",
      [wheelLayout.BESIDE]: "start",
    },
    // Here the text can be longer than the column, and fades where it goes on.
    maskImage: {
      default: null,
      [wheelLayout.BESIDE]:
        "linear-gradient(transparent, black 16px, black 80%, transparent)",
    },
    rowGap: rhythm.tight,
    inlineSize: {
      default: `calc(${wheelTokens.radius} * 0.98)`,
      [wheelLayout.BESIDE]: COLUMN_WIDTH,
    },
    // As tall as the front, whatever the length of its text.
    blockSize: { default: 0, [wheelLayout.BESIDE]: "auto" },
    minBlockSize: { default: "100%", [wheelLayout.BESIDE]: 0 },
    overflowY: "auto",
    padding: {
      default: space._4,
      [SMALL]: space._3,
      [wheelLayout.BESIDE]: `16px 0 ${space._5}`,
    },
    backgroundColor: {
      default: color.card,
      [wheelLayout.BESIDE]: "transparent",
    },
    borderWidth: { default: border.size_1, [wheelLayout.BESIDE]: 0 },
    borderStyle: "solid",
    borderColor: color.border,
    boxShadow: { default: shadow._5, [wheelLayout.BESIDE]: "none" },
    transform: {
      default: "rotateY(180deg)",
      [motionConstants.REDUCED_MOTION]: "none",
      [wheelLayout.BESIDE]: "none",
    },
    opacity: {
      default: null,
      [motionConstants.REDUCED_MOTION]: 0,
      [wheelLayout.BESIDE]: 0,
    },
  },
  backTurned: {
    visibility: "visible",
    transform: "none",
    opacity: 1,
  },
  icon: {
    display: {
      default: "block",
      [SMALL]: "none",
      [wheelLayout.BESIDE]: "none",
    },
    inlineSize: "2.25rem",
    blockSize: "2.25rem",
  },
  // The column beside the wheel is too low to say the name again.
  backName: {
    display: { default: "block", [wheelLayout.BESIDE]: "none" },
  },
  detail: {
    [font.uiBody]: {
      default: null,
      [SMALL]: "0.875rem",
      [wheelLayout.BESIDE]: "0.875rem",
    },
    margin: 0,
    textWrap: { default: "pretty", ":lang(zh)": "wrap" },
  },
  // Both labels hold the width, so that the row does not move.
  turn: {
    display: "grid",
    justifyItems: "center",
  },
  turnLabel: {
    gridArea: "1 / 1",
  },
  actions: {
    position: { default: "static", [wheelLayout.BESIDE]: "absolute" },
    insetBlockEnd: { default: null, [wheelLayout.BESIDE]: 0 },
    insetInlineStart: { default: null, [wheelLayout.BESIDE]: COLUMN_START },
    inlineSize: "max-content",
    display: "flex",
    gap: rhythm.inline,
  },
});
