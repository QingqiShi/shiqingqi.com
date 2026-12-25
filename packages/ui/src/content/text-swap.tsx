"use client";

import * as stylex from "@stylexjs/stylex";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  spectrumNow,
  spectrumRuns,
  type SpectrumRun,
} from "../effect-layer/spectrum-runs.ts";
import { spectrumSweep, spectrumTimes } from "../effect-layer/spectrum.ts";
import { useSpectrum } from "../effect-layer/use-spectrum.ts";
import { WAIT_FADE } from "../effect-layer/wait-fade.ts";
import { waitingText } from "../effect-layer/waiting-text.stylex.ts";
import { mergeRefs } from "../merge-refs.ts";
import { cssSeconds } from "../motion/css-tween.ts";
import { prefersReducedMotion } from "../motion/prefers-reduced-motion.ts";
import { createFlowChange } from "../motion/use-flow-change.ts";
import { duration, motionKeyframes } from "../primitives/motion.stylex.ts";
import { typeModifier } from "../primitives/type.stylex.ts";
import { layer } from "../tokens.stylex.ts";
import type { StyleProp } from "../types.ts";

/** How long the next words can take before the text shows that it waits, in seconds. */
const WAIT_DELAY = 0.4;
/** How long the effect layer can take to get both texts ready, before they fade instead, in seconds. */
const READY = 0.5;
const FADE = cssSeconds(duration._150);

/**
 * - `rest`: one text, as it is.
 * - `waits`: the text shows that its next words are on their way.
 * - `calms`: no next words came, and the text goes back to rest.
 * - `meets`: the next words are there, and the effect layer gets them ready.
 * - `turns`: the effect layer turns the text into the next one.
 * - `fades`: the page fades the text into the next one.
 */
type Stage = "rest" | "waits" | "calms" | "meets" | "turns" | "fades";

interface Shown {
  readonly text: string;
  readonly pending: boolean;
  readonly stage: Stage;
  /** The text that leaves. */
  readonly previous: string | null;
  /** The text that leaves showed that it waited. */
  readonly waited: boolean;
  /**
   * The width in CSS px of the text that leaves, once the next text has its
   * place in the layout, or `null` before that.
   */
  readonly leftWidth: number | null;
}

const atRest = (text: string, pending: boolean): Shown => ({
  text,
  pending,
  stage: "rest",
  previous: null,
  waited: false,
  leftWidth: null,
});

function nextShown(shown: Shown, text: string, pending: boolean): Shown {
  if (text === shown.text) {
    return {
      ...shown,
      pending,
      stage: shown.stage === "waits" ? "calms" : shown.stage,
    };
  }
  if (!shown.pending || pending) return atRest(text, pending);
  return {
    text,
    pending,
    stage: "meets",
    previous: shown.text,
    waited: shown.stage === "waits",
    leftWidth: null,
  };
}

const flowChange = createFlowChange();

function startTimer(seconds: number, then: () => void) {
  const timer = setTimeout(then, seconds * 1000);
  return () => {
    clearTimeout(timer);
  };
}

const isOnScreen = ({ top, bottom }: DOMRect) =>
  document.visibilityState === "visible" &&
  bottom > 0 &&
  top < window.innerHeight;

interface TextSwapProps {
  /**
   * The text to show now: the words so far while `pending`, then the next ones.
   *
   * @zh 当前要显示的文字：`pending` 期间是现有的文字，之后是新的文字。
   */
  text: string;
  /**
   * The next words are on their way. After a moment, the text shows that it
   * waits. When `text` changes as `pending` ends, the text turns into the next
   * one; when it does not change, the text goes back to rest.
   *
   * @zh 新的文字正在路上。稍等片刻后，文字会显示等待状态。`pending` 结束时，如果 `text` 变了，文字会变成新的文字；如果没变，文字恢复原样。
   */
  pending: boolean;
  /**
   * Renders a text. While one text turns into the next, it renders both.
   * Without it, the text shows as it is.
   *
   * @zh 渲染一段文字。一段文字变成另一段时，两段都会渲染。不传时直接显示文字。
   */
  children?: (text: string) => ReactNode;
  /**
   * The most lines a text shows, the last one ending in "…". A clamp around the
   * component would also cut off the change.
   *
   * @zh 一段文字最多显示的行数，最后一行以"…"结尾。如果在组件外面限制行数，变化过程也会被裁掉。
   */
  lines?: number;
  /**
   * The element to render. Use `"span"` where only text can stand, such as in a
   * paragraph. It is a block either way.
   *
   * @default "div"
   * @zh 要渲染的元素。在段落等只能放文字的地方用 `"span"`。两者都是块级。
   */
  as?: "div" | "span";
  /**
   * StyleX styles of the element.
   *
   * @zh 元素的 StyleX 样式。
   */
  css?: StyleProp;
}

/**
 * A text that turns into other words when they arrive, such as a translation
 * that a page shows in place of the original. It stands alone in its block, not
 * in the middle of a line.
 *
 * While the next words are on their way, a light passes over the text. When
 * they arrive, each word is drawn out into threads of colour, which draw in to
 * the next words. What is below then moves to its new place one time. A text
 * that is off the screen changes at once. Outside an `EffectLayerProvider`,
 * without WebGPU, under reduced motion, or when the text is too long for the
 * effect layer, the text dims while it waits and fades into the next one.
 */
export function TextSwap({
  text,
  pending,
  children: render,
  lines,
  as: Tag = "div",
  css,
}: TextSwapProps) {
  const [shown, setShown] = useState(() => atRest(text, pending));
  if (text !== shown.text || pending !== shown.pending) {
    setShown(nextShown(shown, text, pending));
  }
  const { stage, previous, waited, leftWidth } = shown;
  const isMeeting = previous !== null && leftWidth === null;
  const rootRef = useRef<HTMLElement>(null);
  const textRef = useRef<HTMLElement>(null);
  const previousRef = useRef<HTMLElement>(null);
  const runRef = useRef<{ element: Element; run: SpectrumRun } | null>(null);
  const spectrum = useSpectrum();

  useEffect(() => {
    const root = rootRef.current;
    if (stage !== "rest" || !pending || root === null) return;
    let observer: IntersectionObserver | null = null;
    const timer = setTimeout(() => {
      observer = new IntersectionObserver((entries) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) {
          setShown((now) =>
            now.stage === "rest" && now.pending
              ? { ...now, stage: "waits" }
              : now,
          );
        }
      });
      observer.observe(root);
    }, WAIT_DELAY * 1000);
    return () => {
      clearTimeout(timer);
      observer?.disconnect();
    };
  }, [stage, pending, text]);

  useLayoutEffect(() => {
    const timers: (() => void)[] = [];
    const after = (seconds: number, then: () => void) => {
      timers.push(startTimer(seconds, then));
    };
    const inStage = (change: (now: Shown) => Shown) => {
      setShown((now) =>
        now.stage === stage && now.text === text ? change(now) : now,
      );
    };
    const goTo = (next: Stage) => {
      inStage((now) => ({ ...now, stage: next }));
    };
    const rest = () => {
      inStage((now) => atRest(now.text, now.pending));
    };
    const place = () => {
      flowChange.capture(rootRef.current ?? undefined);
      const leftWidth = previousRef.current?.offsetWidth ?? 0;
      inStage((now) => ({ ...now, leftWidth }));
    };
    const begin = (element: Element) => {
      if (runRef.current?.element !== element) {
        const run: SpectrumRun = {
          to: null,
          waitsFrom: null,
          waitsUntil: null,
          startsAt: null,
          sweep: 0,
          onReady: () => {},
        };
        runRef.current = { element, run };
        spectrumRuns.set(element, run);
      }
      return runRef.current.run;
    };
    const end = () => {
      if (runRef.current === null) return;
      spectrumRuns.delete(runRef.current.element);
      runRef.current = null;
    };

    switch (stage) {
      case "rest":
        end();
        break;
      case "waits": {
        if (textRef.current === null) break;
        const run = begin(textRef.current);
        run.waitsFrom = spectrumNow();
        run.waitsUntil = null;
        break;
      }
      case "calms":
        if (runRef.current !== null) {
          runRef.current.run.waitsUntil = spectrumNow();
        }
        after(WAIT_FADE, rest);
        break;
      case "meets": {
        const root = rootRef.current;
        const element = previousRef.current;
        if (
          root === null ||
          element === null ||
          !isOnScreen(root.getBoundingClientRect())
        ) {
          rest();
          break;
        }
        if (prefersReducedMotion() || !spectrumRuns.isDrawn()) {
          goTo("fades");
          break;
        }
        const run = begin(element);
        run.to = textRef.current;
        run.onReady = () => {
          const { top, bottom } = root.getBoundingClientRect();
          run.sweep = spectrumSweep(
            Math.min(bottom, window.innerHeight) - Math.max(top, 0),
          );
          run.startsAt = spectrumNow();
          run.waitsUntil = run.startsAt;
          goTo("turns");
        };
        after(READY, () => {
          goTo("fades");
        });
        break;
      }
      case "turns": {
        const run = runRef.current?.run;
        const next = textRef.current;
        const leaving = previousRef.current;
        if (run === undefined || next === null || leaving === null) {
          rest();
          break;
        }
        const { clear, end: over } = spectrumTimes(run.sweep);
        // The page makes room before the next words need it, and closes the
        // room after the words in it are gone.
        after(next.offsetHeight > leaving.offsetHeight ? 0 : clear, place);
        after(over, rest);
        break;
      }
      case "fades":
        end();
        after(FADE, place);
        after(2 * FADE, rest);
        break;
    }
    return () => {
      for (const stop of timers) stop();
    };
  }, [stage, text]);

  useLayoutEffect(() => {
    if (leftWidth !== null) flowChange.play();
  }, [leftWidth]);

  useEffect(
    () => () => {
      if (runRef.current !== null) spectrumRuns.delete(runRef.current.element);
      runRef.current = null;
    },
    [],
  );

  const isDrawn = stage !== "rest" && stage !== "fades";
  const isQuiet = stage === "waits" || waited;
  const copies =
    previous === null
      ? [{ words: shown.text, leaves: false }]
      : [
          { words: previous, leaves: true },
          { words: shown.text, leaves: false },
        ];
  return (
    <Tag
      ref={mergeRefs<HTMLElement>(rootRef)}
      {...stylex.props(
        styles.root,
        isMeeting && styles.meeting,
        leftWidth !== null && styles.placed,
        css,
      )}
      aria-busy={pending || undefined}
    >
      {copies.map(({ words, leaves }) => {
        return (
          <Tag
            key={words}
            aria-hidden={leaves || undefined}
            inert={leaves}
            {...stylex.props(
              styles.copy,
              isMeeting && styles.together,
              isMeeting && !leaves && styles.unplaced,
              leaves && leftWidth !== null && styles.left(leftWidth),
              isQuiet && (previous === null || leaves) && styles.quiet,
              !leaves &&
                (stage === "meets" || stage === "turns") &&
                styles.kept,
              stage === "fades" && (leaves ? styles.fadeOut : styles.fadeIn),
            )}
          >
            <Tag
              ref={mergeRefs<HTMLElement>(
                leaves ? previousRef : textRef,
                isDrawn ? spectrum : undefined,
              )}
              data-effect-content=""
              {...stylex.props(styles.block)}
            >
              <Tag
                {...stylex.props(
                  styles.block,
                  lines !== undefined && typeModifier.lines(lines),
                  styles.words,
                )}
              >
                {render === undefined ? words : render(words)}
              </Tag>
            </Tag>
          </Tag>
        );
      })}
    </Tag>
  );
}

const DRAWN_BY_EFFECT = ":is([data-effect-content-drawn] > *)";

const fadeOut = stylex.keyframes({ to: { opacity: 0 } });

const styles = stylex.create({
  root: { display: "block", minInlineSize: 0 },
  placed: { position: "relative", zIndex: layer.base },
  block: { display: "block" },
  copy: {
    display: "block",
    transitionProperty: "opacity",
    transitionDuration: waitingText.fade,
    transitionTimingFunction: "linear",
  },
  // Before the next text has its place, the box is as wide as both texts need
  // and as tall as the one that leaves, so that each breaks its lines as it
  // does alone, also in a box that is as wide as its text.
  meeting: { display: "grid", gridTemplateColumns: "minmax(0, auto)" },
  together: { gridArea: "1 / 1", minInlineSize: 0 },
  unplaced: { blockSize: 0 },
  left: (width: number) => ({
    position: "absolute",
    zIndex: layer.base,
    insetBlockStart: 0,
    insetInlineStart: 0,
    inlineSize: width,
  }),
  quiet: { opacity: waitingText.ink },
  // The snapshot of a text needs the text on the page, so `opacity: 0` cannot hide it.
  kept: { filter: "opacity(0)" },
  words: { filter: { default: null, [DRAWN_BY_EFFECT]: "opacity(0)" } },
  fadeIn: {
    animationName: motionKeyframes.fadeIn,
    animationDuration: duration._150,
    animationDelay: duration._150,
    animationTimingFunction: "ease",
    animationFillMode: "backwards",
  },
  fadeOut: {
    animationName: fadeOut,
    animationDuration: duration._150,
    animationTimingFunction: "ease",
    animationFillMode: "forwards",
  },
});
