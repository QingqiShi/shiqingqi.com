"use client";

import { PlayIcon } from "@phosphor-icons/react/dist/ssr/Play";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { breakpoints, pointer } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { Button } from "@tuja/ui/components/button";
import { useResolvedTheme } from "@tuja/ui/hooks/use-resolved-theme";
import { useReducedMotion } from "@tuja/ui/motion/use-reduced-motion";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { flex } from "@tuja/ui/primitives/flex.stylex";
import { absoluteFill } from "@tuja/ui/primitives/layout.stylex";
import { animate } from "@tuja/ui/primitives/motion.stylex";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, font, rhythm, space } from "@tuja/ui/tokens.stylex";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { PROJECT_MARKS } from "#src/home/project-marks.ts";
import { createConfetti } from "./create-confetti.ts";
import { runLightSnake, type SnakeStage } from "./run-light-snake.ts";

/** A snake made of the light of the first screen. It collects the projects. */
export function LightSnake() {
  const isDark = useResolvedTheme() === "dark";
  const isStill = useReducedMotion();
  const boardRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const foodRef = useRef<HTMLDivElement>(null);
  const invitationRef = useRef<HTMLSpanElement>(null);
  const shelfRef = useRef<HTMLDivElement>(null);
  const confettiCanvasRef = useRef<HTMLCanvasElement>(null);
  const playRef = useRef<HTMLButtonElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const gameRef = useRef<ReturnType<typeof runLightSnake>>(undefined);
  const [stage, setStage] = useState<SnakeStage>("demo");
  const [collected, setCollected] = useState(0);

  const onChange = useEffectEvent(
    (
      next: { stage: SnakeStage; collected: number },
      confetti: ReturnType<typeof createConfetti>,
    ) => {
      // The second button goes away with the win, and must not take the focus with it.
      if (next.stage !== "won" && againRef.current === document.activeElement) {
        playRef.current?.focus({ preventScroll: true });
      }
      if (next.stage !== "won") confetti.fadeOut();
      else if (!isStill && shelfRef.current) {
        confetti.launch([...shelfRef.current.children]);
      }
      setStage(next.stage);
      setCollected(next.collected);
    },
  );

  useEffect(() => {
    if (
      !boardRef.current ||
      !canvasRef.current ||
      !foodRef.current ||
      !confettiCanvasRef.current
    ) {
      return;
    }
    const confetti = createConfetti(confettiCanvasRef.current);
    const game = runLightSnake({
      board: boardRef.current,
      canvas: canvasRef.current,
      food: foodRef.current,
      invitation: invitationRef,
      total: PROJECT_MARKS.length,
      onChange: (next) => {
        onChange(next, confetti);
      },
    });
    gameRef.current = game;
    return () => {
      game.stop();
      confetti.clear();
    };
  }, []);

  useEffect(() => {
    gameRef.current?.setLook({ isDark, isStill });
  }, [isDark, isStill]);

  const isPlaying = stage === "playing";
  const isEndless = collected >= PROJECT_MARKS.length && stage !== "won";
  const next = PROJECT_MARKS[collected % PROJECT_MARKS.length];
  const howToPlay = (
    <>
      <span css={styles.touchOnly}>
        {t({
          en: "Swipe to turn. Collect all nine.",
          zh: "滑动转向，收齐九个项目",
        })}
      </span>
      <span css={styles.keysOnly}>
        {t({
          en: "Turn with the arrow keys. Collect all nine.",
          zh: "用方向键转向，收齐九个项目",
        })}
      </span>
    </>
  );
  const again = t({ en: "Play again", zh: "再来一局" });
  const invitations: Record<
    SnakeStage,
    { action: string; note: React.ReactNode } | undefined
  > = {
    demo: {
      action: t({ en: "Play snake", zh: "玩一局贪吃蛇" }),
      note: howToPlay,
    },
    playing: undefined,
    over: {
      action: again,
      note: isEndless ? (
        <>
          {t({ en: "You collected ", zh: "这一局一共收了 " })}
          {collected}
          {t({ en: ".", zh: " 个。" })}
        </>
      ) : (
        howToPlay
      ),
    },
    won: {
      action: t({ en: "Continue in endless mode", zh: "继续无限模式" }),
      note: t({
        en: "That's all nine. Thank you for coming all this way.",
        zh: "九个都收齐了，谢谢你一路看到这里。",
      }),
    },
  };
  const invitation = invitations[stage];

  return (
    <div css={styles.root}>
      <div ref={boardRef} css={[styles.board, isPlaying && styles.boardInPlay]}>
        {isEndless && isPlaying && (
          <div
            aria-hidden="true"
            css={[
              absoluteFill.all,
              flex.center,
              typeRole.fluidDisplay,
              typeModifier.numeric,
              animate.fadeIn,
              styles.count,
            ]}
          >
            {collected}
          </div>
        )}
        <canvas ref={canvasRef} css={[absoluteFill.all, styles.canvas]} />
        <div ref={foodRef} aria-hidden="true" css={[styles.food, next.tone]}>
          <next.icon weight="fill" {...stylex.props(styles.foodIcon)} />
        </div>
        <div css={[absoluteFill.all, styles.controls]}>
          {/* The whole board is the button, and the label shows where to press. */}
          <button
            ref={playRef}
            type="button"
            aria-label={invitation ? undefined : again}
            onClick={() => {
              if (stage === "won") gameRef.current?.goOn();
              else if (!isPlaying) gameRef.current?.start();
            }}
            css={[
              buttonReset.base,
              stylex.defaultMarker(),
              styles.play,
              isPlaying && styles.playInPlay,
            ]}
          >
            {invitation && (
              <span ref={invitationRef} css={styles.invitation}>
                <PlayIcon
                  weight="fill"
                  aria-hidden="true"
                  {...stylex.props(styles.playIcon)}
                />
                <span css={styles.invitationText}>
                  <span css={typeRole.h3}>{invitation.action}</span>{" "}
                  <span css={typeRole.bodySmall}>{invitation.note}</span>
                </span>
              </span>
            )}
          </button>
          {stage === "won" && (
            <Button
              ref={againRef}
              onClick={() => gameRef.current?.start()}
              css={styles.again}
            >
              {again}
            </Button>
          )}
        </div>
        <p role="status" css={a11y.srOnly}>
          {(stage === "won" || (stage === "over" && isEndless)) &&
            invitation?.note}
        </p>
      </div>
      <div
        ref={shelfRef}
        role="img"
        aria-label={`${t({ en: "Projects collected: ", zh: "收集的项目：" })}${String(collected)}${isEndless ? "" : ` / ${String(PROJECT_MARKS.length)}`}`}
        css={[flex.row, styles.shelf]}
      >
        {PROJECT_MARKS.map(({ id, icon: Icon, tone }, slot) => (
          <span
            key={id}
            css={[styles.mark, slot < collected && [styles.markLit, tone]]}
          >
            <Icon weight="fill" {...stylex.props(styles.markIcon)} />
          </span>
        ))}
      </div>
      <canvas
        ref={confettiCanvasRef}
        aria-hidden="true"
        css={[absoluteFill.all, styles.confetti]}
      />
    </div>
  );
}

const styles = stylex.create({
  root: {
    position: "relative",
    isolation: "isolate",
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minBlockSize: 0,
  },
  board: {
    position: "relative",
    flexGrow: 1,
    minBlockSize: "280px",
    overflow: "clip",
    userSelect: "none",
  },
  // Only a game in play takes the swipes. At any other time they scroll.
  boardInPlay: {
    touchAction: "none",
  },
  canvas: {
    inlineSize: "100%",
    blockSize: "100%",
    // The light fades out at the edges, where the snake leaves and comes in.
    maskImage: `linear-gradient(transparent, black ${space._7}, black calc(100% - ${space._7}), transparent)`,
  },
  food: {
    position: "absolute",
    insetInlineStart: "-16px",
    insetBlockStart: "-16px",
    inlineSize: "32px",
    blockSize: "32px",
    pointerEvents: "none",
  },
  foodIcon: {
    inlineSize: "100%",
    blockSize: "100%",
  },
  count: {
    [font.vpDisplay]: "min(38vw, 45svh, 20rem)",
    color: color.foreground,
    opacity: 0.1,
    pointerEvents: "none",
  },
  // The paper falls behind the words, as the snake does. The words have the
  // middle row, so they stay in the middle of the board with a button below.
  controls: {
    display: "grid",
    zIndex: 1,
    gridTemplateRows: "minmax(0, 1fr) auto minmax(0, 1fr)",
  },
  play: {
    gridArea: "1 / 1 / -1 / 1",
    display: "grid",
    gridTemplateRows: "subgrid",
    placeItems: "center",
    cursor: "pointer",
    // The edges of the board fade, so the words show the focus.
    outlineColor: "transparent",
  },
  // The snake shows that the board has the keys.
  playInPlay: {
    cursor: "none",
  },
  again: {
    gridArea: "3 / 1",
    justifySelf: "center",
    alignSelf: "start",
    marginBlockStart: rhythm.item,
  },
  // One solid shape, so that the snake can pass behind the words.
  invitation: {
    gridRow: 2,
    display: "flex",
    alignItems: "center",
    gap: rhythm.item,
    marginInline: rhythm.item,
    paddingBlock: space._4,
    paddingInlineStart: space._6,
    paddingInlineEnd: space._7,
    borderRadius: border.radius_round,
    cornerShape: "round",
    textAlign: "start",
    color: color.background,
    backgroundColor: color.foreground,
    outlineWidth: border.size_2,
    outlineStyle: "solid",
    outlineOffset: border.size_3,
    outlineColor: {
      default: "transparent",
      [stylex.when.ancestor(":focus-visible")]: color.ring,
    },
    scale: {
      default: 1,
      [stylex.when.ancestor(":active")]: 0.97,
      [pointer.canHover]: {
        default: 1,
        [stylex.when.ancestor(":hover")]: 1.04,
        [stylex.when.ancestor(":active")]: 0.98,
      },
    },
    transitionProperty: "scale",
    transitionDuration: "200ms",
  },
  playIcon: {
    flexShrink: 0,
    inlineSize: "28px",
    blockSize: "28px",
  },
  invitationText: {
    display: "grid",
  },
  confetti: {
    inlineSize: "100%",
    blockSize: "100%",
    pointerEvents: "none",
    // Paper that falls past the shelf fades out before the edge cuts it off.
    maskImage: `linear-gradient(black calc(100% - ${space._7}), transparent)`,
  },
  touchOnly: {
    display: { default: "none", [pointer.coarse]: "inline" },
  },
  keysOnly: {
    display: { default: "inline", [pointer.coarse]: "none" },
  },
  shelf: {
    justifyContent: "center",
    gap: { default: rhythm.item, [breakpoints.md]: rhythm.group },
    paddingBlock: space._4,
  },
  mark: {
    display: "grid",
    color: color.mutedForeground,
    opacity: 0.35,
    transitionProperty: "opacity, color, scale",
    transitionDuration: "300ms",
  },
  markLit: {
    opacity: 1,
  },
  markIcon: {
    inlineSize: "20px",
    blockSize: "20px",
  },
});
