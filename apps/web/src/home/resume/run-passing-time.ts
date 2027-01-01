import { px } from "@tuja/ui/motion/px";
import { onLanding } from "../on-landing.ts";
import type { Comb } from "./create-comb.ts";

/** The way of the light from the first month to now. */
const RUN_MS = 1050;
/** The light hits now, and the shock runs back along the ruler. */
const SETTLE_MS = 1100;
const SHOCK_SECONDS = 0.5;
const OVERSHOOT = 30;
const LONGEST_TRAIL = 0.5;

export interface Span {
  /** Months, as `monthIndex` counts them. */
  from: number;
  /** Where the next span begins. */
  until: number;
  /** Months to show when the light has passed. */
  months: number;
}

/** The elements of the spans, by the id of the span. */
export type SpanElements = Partial<Record<string, HTMLElement | null>>;

interface PassingTime {
  root: HTMLElement;
  light: HTMLElement;
  trail: HTMLElement;
  comb: Comb;
  spans: Record<string, Span>;
  lit: SpanElements;
  names: SpanElements;
  durations: SpanElements;
  format: (months: number) => string;
}

/** The years of a child are slow, and each later one goes by faster. */
const wayAt = (time: number) => 0.22 * time + 0.78 * time ** 2.6;
const speedAt = (time: number) => (0.22 + 2.028 * time ** 1.6) / 2.248;

/**
 * When the page comes to rest on the list, a light runs up the ruler from the
 * first month to now. It bends the marks, draws each span and throws out its
 * name. A visitor who leaves before its end sees all of it the next time.
 * Returns what ends the run at once.
 */
export function runPassingTime({
  root,
  light,
  trail,
  comb,
  spans,
  lit,
  names,
  durations,
  format,
}: PassingTime) {
  const all = Object.entries(spans);
  const start = Math.min(...all.map(([, span]) => span.from));
  const end = Math.max(...all.map(([, span]) => span.until));
  const reached = new Map<string, number>();
  let frame = 0;

  const showSpans = (month: number, now: number) => {
    for (const [id, { from, until, months }] of all) {
      const passed = Math.max(0, Math.min(1, (month - from) / (until - from)));
      const litElement = lit[id];
      if (litElement) {
        litElement.style.clipPath =
          passed === 1
            ? ""
            : `inset(${((1 - passed) * 100).toFixed(2)}% -100vmax -20px -100vmax)`;
      }
      const duration = durations[id];
      if (duration) {
        duration.style.opacity = passed > 0 ? "" : "0";
        duration.textContent = format(Math.round(months * passed));
      }
      const name = names[id];
      if (!name) continue;
      if (passed > 0 && !reached.has(id)) reached.set(id, now);
      const seconds = (now - (reached.get(id) ?? now)) / 1000;
      const sway = Math.exp(-9 * seconds) * Math.cos(15 * seconds);
      // The whole row, because its arrow would wait there alone.
      name
        .closest("button")
        ?.style.setProperty("opacity", Math.min(1, seconds / 0.14).toFixed(3));
      name.style.translate = `${px(-22 * sway)} 0`;
    }
  };
  const placeLight = (
    month: number,
    height: number,
    beyond: number,
    length: number,
  ) => {
    const y = ((end - month) / (end - start)) * height - beyond;
    light.style.translate = `0 ${px(y)}`;
    trail.style.translate = `0 ${px(y)}`;
    trail.style.scale = `1 ${length.toFixed(4)}`;
  };
  const rewind = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    reached.clear();
    light.style.transform = "";
    showSpans(start, 0);
    placeLight(start, root.clientHeight, 0, 0);
  };
  const finish = () => {
    stopWatching();
    cancelAnimationFrame(frame);
    showSpans(end, 0);
    for (const [id] of all) {
      names[id]?.closest("button")?.style.removeProperty("opacity");
      names[id]?.style.removeProperty("translate");
    }
    light.style.translate = "";
    light.style.transform = "";
    trail.style.scale = "1 0";
  };
  const begin = () => {
    if (frame) return;
    const height = root.clientHeight;
    let began: number | undefined;
    let passedTo = start;
    const run = (now: number) => {
      began ??= now;
      const time = Math.min((now - began) / RUN_MS, 1);
      const month = start + wayAt(time) * (end - start);
      showSpans(month, now);
      if (passedTo < end) {
        const speed = speedAt(time);
        comb.sweep(passedTo, month, 0, -(0.35 + 0.65 * speed));
        placeLight(
          month,
          height,
          0,
          Math.min(speed * LONGEST_TRAIL, wayAt(time)),
        );
        passedTo = month;
        if (month >= end) comb.sweep(end, start, SHOCK_SECONDS, 0.75);
      } else {
        const since = (now - began - RUN_MS) / 1000;
        if (since * 1000 >= SETTLE_MS) {
          finish();
          return;
        }
        const beyond = OVERSHOOT * Math.exp(-7 * since) * Math.sin(17 * since);
        placeLight(end, height, beyond, LONGEST_TRAIL * Math.exp(-9 * since));
        light.style.transform = `scaleX(${(1 + 1.4 * Math.exp(-6 * since)).toFixed(3)})`;
      }
      frame = requestAnimationFrame(run);
    };
    frame = requestAnimationFrame(run);
  };

  rewind();
  const stopWatching = onLanding(root, { land: begin, leave: rewind });
  return finish;
}
