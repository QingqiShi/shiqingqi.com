import { useEffect, useState } from "react";

const TICK_MS = 100;

/** The clock of a replay that lasts `duration` milliseconds and starts at `start` (Infinity is the end). It advances only while the replay plays, the page is visible and nothing holds it. */
export function usePlayback(duration: number, start: number) {
  const [at, setAt] = useState(start);
  const [origin, setOrigin] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [held, setHeld] = useState(false);
  const [speed, setSpeed] = useState(1);
  const position = Math.min(at, duration);
  const ended = position >= duration;
  const runs = playing && !ended && !held;

  useEffect(() => {
    if (!runs) return;
    let before = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const passed = document.hidden ? 0 : (now - before) * speed;
      before = now;
      setAt((current) => Math.min(duration, current + passed));
    }, TICK_MS);
    return () => {
      clearInterval(timer);
    };
  }, [runs, speed, duration]);

  const toggle = () => {
    if (ended) {
      setAt(0);
      setOrigin(-1);
    }
    setPlaying(ended || !playing);
  };
  const seek = (to: number) => {
    setAt(to);
    setOrigin(to);
  };

  const toEnd = () => {
    setAt(Infinity);
    setPlaying(false);
  };

  return {
    position,
    /** The position that the reader last moved to. Only what comes after it counts as just happened. */
    origin,
    playing: playing && !ended,
    ended,
    speed,
    setSpeed,
    toggle,
    seek,
    toEnd,
    hold: setHeld,
  };
}
