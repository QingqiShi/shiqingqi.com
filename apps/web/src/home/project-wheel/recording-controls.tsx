"use client";

import { PauseIcon } from "@phosphor-icons/react/dist/ssr/Pause";
import { PlayIcon } from "@phosphor-icons/react/dist/ssr/Play";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { absoluteFill } from "@tuja/ui/primitives/layout.stylex";
import { duration } from "@tuja/ui/primitives/motion.stylex";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, controlSize, rhythm, space } from "@tuja/ui/tokens.stylex";
import { useEffect, useRef, type RefObject } from "react";
import { cardTokens, wheelLayout } from "./project-wheel.stylex.ts";

interface RecordingControlsProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  isPlaying: boolean;
  onToggle: () => void;
  onSeek: () => void;
}

const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60))}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** Play, pause, and a line to move along the recording. */
export function RecordingControls({
  videoRef,
  isPlaying,
  onToggle,
  onSeek,
}: RecordingControlsProps) {
  const lineRef = useRef<HTMLDivElement>(null);
  const passedRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const resumesRef = useRef(false);
  const touchedAtRef = useRef<number>(undefined);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;
    const abort = new AbortController();
    const { signal } = abort;
    let frame = 0;
    const paint = () => {
      const { currentTime, duration } = element;
      if (!Number.isFinite(duration) || duration === 0) return;
      const at = Math.min(currentTime / duration, 1);
      if (passedRef.current)
        passedRef.current.style.scale = `${at.toFixed(4)} 1`;
      if (handleRef.current) {
        handleRef.current.style.translate = `${(at * 100).toFixed(2)}% 0`;
      }
    };
    const tell = () => {
      paint();
      const { currentTime, duration } = element;
      if (!Number.isFinite(duration)) return;
      if (timeRef.current) timeRef.current.textContent = clock(currentTime);
      if (inputRef.current) {
        inputRef.current.max = String(duration);
        inputRef.current.value = String(currentTime);
        inputRef.current.ariaValueText = `${clock(currentTime)} / ${clock(duration)}`;
      }
    };
    const run = () => {
      paint();
      frame = requestAnimationFrame(run);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      tell();
    };
    const start = () => {
      cancelAnimationFrame(frame);
      run();
    };
    element.addEventListener("play", start, { signal });
    element.addEventListener("pause", stop, { signal });
    for (const event of ["loadedmetadata", "timeupdate", "seeking"]) {
      element.addEventListener(event, tell, { signal });
    }
    tell();
    if (!element.paused) start();
    return () => {
      abort.abort();
      cancelAnimationFrame(frame);
    };
  }, [videoRef]);

  const seek = (seconds: number) => {
    const element = videoRef.current;
    if (!element || !Number.isFinite(element.duration)) return;
    // The very end would count as played through.
    element.currentTime = Math.max(
      0,
      Math.min(seconds, element.duration - 0.05),
    );
  };
  const startSeek = () => {
    if (!videoRef.current) return;
    resumesRef.current = !videoRef.current.paused;
    videoRef.current.pause();
    onSeek();
  };
  const seekTo = (clientX: number) => {
    const line = lineRef.current?.getBoundingClientRect();
    if (!line || !videoRef.current) return;
    seek(((clientX - line.left) / line.width) * videoRef.current.duration);
  };
  const Icon = isPlaying ? PauseIcon : PlayIcon;

  return (
    <div css={styles.controls}>
      <button
        type="button"
        aria-label={
          isPlaying
            ? t({ en: "Pause the recording", zh: "暂停录屏" })
            : t({ en: "Play the recording", zh: "播放录屏" })
        }
        onClick={onToggle}
        css={[buttonReset.base, styles.button]}
      >
        <Icon weight="fill" aria-hidden="true" />
      </button>
      <div
        ref={lineRef}
        css={styles.line}
        onPointerDown={(event) => {
          if (event.button !== 0 || !videoRef.current) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          // A finger can be about to scroll the page.
          if (event.pointerType === "touch") {
            touchedAtRef.current = event.clientX;
            return;
          }
          startSeek();
          seekTo(event.clientX);
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const touchedAt = touchedAtRef.current;
          if (touchedAt !== undefined) {
            if (Math.abs(event.clientX - touchedAt) < DRAG) return;
            touchedAtRef.current = undefined;
            startSeek();
          }
          seekTo(event.clientX);
        }}
        onPointerUp={(event) => {
          if (touchedAtRef.current === undefined) return;
          touchedAtRef.current = undefined;
          startSeek();
          seekTo(event.clientX);
        }}
        onLostPointerCapture={() => {
          touchedAtRef.current = undefined;
          if (!resumesRef.current) return;
          resumesRef.current = false;
          void videoRef.current?.play().catch(() => undefined);
        }}
      >
        <input
          ref={inputRef}
          type="range"
          min={0}
          max={1}
          step={1}
          defaultValue={0}
          aria-label={t({ en: "Place in the recording", zh: "录屏进度" })}
          onChange={(event) => {
            onSeek();
            seek(event.currentTarget.valueAsNumber);
          }}
          css={[a11y.focusRing, absoluteFill.all, styles.input]}
        />
        <div css={styles.track}>
          <div ref={passedRef} css={[absoluteFill.all, styles.passed]} />
        </div>
        <div ref={handleRef} css={styles.rail}>
          <div css={styles.handle} />
        </div>
      </div>
      <span
        ref={timeRef}
        aria-hidden="true"
        css={[typeRole.caption, typeModifier.numeric, styles.time]}
      >
        0:00
      </span>
    </div>
  );
}

const HANDLE = "12px";
/** How far a finger goes along the line before it moves the recording. */
const DRAG = 6;

const styles = stylex.create({
  controls: {
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr) auto",
    alignItems: "center",
    columnGap: rhythm.inline,
    position: "absolute",
    insetInline: 0,
    insetBlockEnd: space._1,
    blockSize: "2.5rem",
    paddingInline: `${space._2} ${space._4}`,
    opacity: cardTokens.controlsOpacity,
    pointerEvents: cardTokens.controlsPointer,
    transitionProperty: "opacity",
    transitionDuration: duration._300,
    color: color.foreground,
    cursor: "default",
  },
  button: {
    display: "grid",
    placeItems: "center",
    inlineSize: "1.75rem",
    blockSize: "1.75rem",
    fontSize: controlSize._4,
    color: "inherit",
  },
  line: {
    position: "relative",
    display: "grid",
    alignItems: "center",
    blockSize: "1.75rem",
    cursor: "pointer",
    touchAction: "pan-y",
  },
  // The keyboard and a screen reader move this one. A pointer moves the line.
  input: {
    margin: 0,
    opacity: { default: 0, ":focus-visible": 1 },
    appearance: "none",
    backgroundColor: "transparent",
    pointerEvents: "none",
    borderRadius: border.radius_2,
    cornerShape: "squircle",
    "::-webkit-slider-thumb": { appearance: "none" },
    "::-moz-range-thumb": { opacity: 0 },
  },
  track: {
    position: "relative",
    overflow: "hidden",
    blockSize: "4px",
    borderRadius: border.radius_round,
    cornerShape: "round",
    backgroundColor: `color-mix(in oklab, ${color.foreground} 18%, transparent)`,
  },
  passed: {
    backgroundColor: color.foreground,
    transformOrigin: "left",
    scale: "0 1",
  },
  rail: {
    position: "absolute",
    insetInline: 0,
    insetBlockStart: `calc(50% - ${HANDLE} / 2)`,
    pointerEvents: "none",
  },
  handle: {
    inlineSize: HANDLE,
    blockSize: HANDLE,
    marginInlineStart: `calc(${HANDLE} / -2)`,
    borderRadius: border.radius_round,
    cornerShape: "round",
    backgroundColor: color.foreground,
  },
  time: {
    display: { default: "inline", [wheelLayout.BESIDE]: "none" },
  },
});
