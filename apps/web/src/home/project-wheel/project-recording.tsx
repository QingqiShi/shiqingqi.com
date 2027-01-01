"use client";

import * as stylex from "@stylexjs/stylex";
import { useLocale } from "@tuja/i18n/use-locale";
import { color } from "@tuja/ui/color.stylex";
import { useIsHydrated } from "@tuja/ui/hooks/use-is-hydrated";
import { useResolvedTheme } from "@tuja/ui/hooks/use-resolved-theme";
import { useReducedMotion } from "@tuja/ui/motion/use-reduced-motion";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { absoluteFill } from "@tuja/ui/primitives/layout.stylex";
import { duration } from "@tuja/ui/primitives/motion.stylex";
import { border, shadow } from "@tuja/ui/tokens.stylex";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { RECORDINGS_ORIGIN } from "#src/recordings-origin.ts";
import { cardTokens } from "./project-wheel.stylex.ts";
import { RecordingControls } from "./recording-controls.tsx";
import { useAwake } from "./use-awake.ts";

interface ProjectRecordingProps {
  project: string;
  /** The wheel rests on this project. */
  isCurrent: boolean;
  /** The visitor sees the back of the card, so the recording waits. */
  isCovered: boolean;
  /** A control in the corner, which shows and hides with the others. */
  cornerControl: ReactNode;
  onControl: () => void;
  onEnded: () => void;
}

/**
 * A recording of the project in use. Its controls lie over it, and go away
 * after a few seconds while it plays. A press on the recording brings them back.
 */
export function ProjectRecording({
  project,
  isCurrent,
  isCovered,
  cornerControl,
  onControl,
  onEnded,
}: ProjectRecordingProps) {
  const locale = useLocale();
  const theme = useResolvedTheme();
  const isHydrated = useIsHydrated();
  const reducedMotion = useReducedMotion();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  /** What the visitor chose for this project, or undefined before they did. */
  const [choice, setChoice] = useState<"play" | "pause">();
  const { isAwake, wake, sleep } = useAwake();
  if (!isCurrent && choice) setChoice(undefined);
  if (!isCurrent && isPlaying) setIsPlaying(false);
  const source = `${RECORDINGS_ORIGIN}/${project}-${locale}-${theme}`;
  const hasVideo = isHydrated && isCurrent;
  const shouldPlay =
    !isCovered && (choice ? choice === "play" : !reducedMotion);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !shouldPlay) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        // The browser can refuse to play, such as in a low power mode. The
        // first frame and the play button then stay.
        if (entry.isIntersecting) void video.play().catch(() => undefined);
        else video.pause();
      },
      { threshold: 0.5 },
    );
    observer.observe(video);
    return () => {
      observer.disconnect();
      video.pause();
    };
  }, [hasVideo, source, shouldPlay]);

  const hasControls = isCurrent && (isAwake || !isPlaying);

  return (
    <div
      onClick={() => {
        onControl();
        if (isPlaying && isAwake) sleep();
        else wake();
      }}
      css={styles.player}
    >
      <div css={[corner.radius_4, styles.screen]}>
        {isHydrated && (
          // The recordings change without a build, so next/image cannot know them.
          <img
            src={`${source}.jpg`}
            alt=""
            draggable={false}
            onError={(event) => {
              event.currentTarget.style.visibility = "hidden";
            }}
            onLoad={(event) => {
              event.currentTarget.style.visibility = "";
            }}
            css={[absoluteFill.all, styles.picture]}
          />
        )}
        {hasVideo && (
          <video
            key={source}
            ref={videoRef}
            src={`${source}.mp4`}
            muted
            playsInline
            preload="auto"
            onPlay={() => {
              setIsPlaying(true);
              wake();
            }}
            onPause={() => {
              setIsPlaying(false);
            }}
            onEnded={() => {
              setChoice("pause");
              onEnded();
            }}
            css={[absoluteFill.all, styles.picture]}
          />
        )}
        <div css={[absoluteFill.all, corner.radius_4, styles.edge]} />
      </div>
      <div
        data-card-control=""
        onClick={(event) => {
          event.stopPropagation();
        }}
        onPointerMove={wake}
        css={[
          absoluteFill.all,
          styles.controls,
          !hasControls && styles.controlsAway,
        ]}
      >
        <div css={[absoluteFill.all, corner.radius_4, styles.shade]} />
        {cornerControl}
        <RecordingControls
          key={`${source}-${String(hasVideo)}`}
          videoRef={videoRef}
          isPlaying={hasVideo && isPlaying}
          onToggle={() => {
            onControl();
            // A browser that refused to play by itself does so on a press.
            if (!isPlaying)
              void videoRef.current?.play().catch(() => undefined);
            setChoice(isPlaying ? "pause" : "play");
          }}
          onSeek={onControl}
        />
      </div>
    </div>
  );
}

const styles = stylex.create({
  player: {
    position: "relative",
  },
  screen: {
    position: "relative",
    aspectRatio: "3 / 4",
    overflow: "hidden",
    backgroundColor: color.card,
    boxShadow: shadow._5,
  },
  // Above the picture, so that a dark recording has an edge on the dark page.
  edge: {
    boxShadow: `inset 0 0 0 ${border.size_1} ${color.border}`,
  },
  picture: {
    inlineSize: "100%",
    blockSize: "100%",
    objectFit: "cover",
  },
  // Only the controls take the pointer, and the recording between them does not.
  controls: {
    pointerEvents: "none",
  },
  // Hides the recording behind the controls, whose own buttons look like these.
  shade: {
    backgroundImage: `linear-gradient(to top, ${color.background} 2.75rem, transparent 7rem)`,
    opacity: cardTokens.controlsOpacity,
    transitionProperty: "opacity",
    transitionDuration: duration._300,
  },
  controlsAway: {
    [cardTokens.controlsPointer]: {
      default: "none",
      ":has(:focus-visible)": "auto",
    },
    [cardTokens.controlsOpacity]: {
      default: "0",
      ":has(:focus-visible)": "1",
    },
  },
});
