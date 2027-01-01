import { createScrap } from "./create-scrap.ts";
import { createStreamer } from "./create-streamer.ts";
import { between, type Paper } from "./launch-speed.ts";
import { paperColors } from "./paper-colors.ts";

/** Seconds from the shot of one icon to the shot of the next. */
const STAGGER = 0.055;
/** Most paper has left the picture by then, in seconds from the first shot. */
const SPAN = 7.5;
/** Seconds in which the last of it fades out. */
const FADE = 0.9;
const LONGEST_FRAME = 1 / 20;
const LONGEST_STEP = 1 / 60;

interface Flight {
  paper: Paper;
  /** Seconds until it leaves the icon. */
  wait: number;
}

interface Cannon {
  mark: Element;
  /** Seconds until it shoots. */
  wait: number;
  /** Where its paper goes, as a share of the width of the canvas. */
  aim: number;
}

/** Streamers and confetti that shoot up from a row of icons, in their colours. */
export function createConfetti(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  let flights: Flight[] = [];
  let cannons: Cannon[] = [];
  let frame = 0;
  let last = 0;
  let age = 0;
  let end = SPAN;

  const shoot = ({ mark, aim }: Cannon) => {
    const stage = canvas.getBoundingClientRect();
    const box = mark.getBoundingClientRect();
    const from = {
      x: box.left + box.width / 2 - stage.left,
      y: box.top + box.height / 2 - stage.top,
    };
    // An icon takes on its own colour only when it lights up, so the last one
    // has it by now but not at the start.
    const colors = paperColors(getComputedStyle(mark).color);
    const roominess = Math.sqrt((stage.width * stage.height) / (390 * 700));
    const scale = Math.min(Math.max(roominess ** 0.5, 0.9), 1.3);
    const crowd = Math.min(Math.max(roominess, 0.7), 2);
    const add = (create: typeof createScrap, count: number, lowest: number) => {
      for (let i = 0; i < count; i++) {
        const target = (aim + between(-0.11, 0.11)) * stage.width;
        flights.push({
          paper: create({
            from,
            height: from.y * (lowest + (1 - lowest) * Math.random() ** 0.75),
            aside: target - from.x,
            colors,
            scale,
          }),
          wait: between(0, 0.12),
        });
      }
    };
    add(createScrap, Math.round(22 * crowd), 0.2);
    add(createStreamer, Math.round(3.6 * crowd), 0.34);
  };

  const clear = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    flights = [];
    cannons = [];
    // An empty canvas gives its memory back.
    canvas.width = 0;
  };

  const run = (now: number) => {
    if (!context) return;
    const seconds = Math.min((now - last) / 1000, LONGEST_FRAME);
    last = now;
    age += seconds;
    for (const cannon of cannons) {
      cannon.wait -= seconds;
      if (cannon.wait <= 0) shoot(cannon);
    }
    cannons = cannons.filter(({ wait }) => wait > 0);

    const { clientWidth: width, clientHeight: height } = canvas;
    const density = Math.min(devicePixelRatio, 2);
    if (
      canvas.width !== Math.round(width * density) ||
      canvas.height !== Math.round(height * density)
    ) {
      canvas.width = Math.round(width * density);
      canvas.height = Math.round(height * density);
    }
    context.setTransform(density, 0, 0, density, 0, 0);
    context.clearRect(0, 0, width, height);
    const steps = Math.ceil(seconds / LONGEST_STEP);
    for (const flight of flights) {
      flight.wait -= seconds;
      if (flight.wait > 0) continue;
      for (let i = 0; i < steps; i++) flight.paper.move(seconds / steps);
      flight.paper.draw(context);
    }
    if (age > end - FADE) {
      // Paper that fades by itself would show where its folds overlap.
      context.globalCompositeOperation = "destination-in";
      context.globalAlpha = Math.max((end - age) / FADE, 0);
      context.fillRect(0, 0, width, height);
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
    }
    flights = flights.filter(({ paper }) => paper.top < height);
    if (age < end && (flights.length > 0 || cannons.length > 0)) {
      frame = requestAnimationFrame(run);
    } else {
      clear();
    }
  };

  return {
    /** Shoots from each icon, from the first to the last. */
    launch(marks: readonly Element[]) {
      cannons = marks.map((mark, i) => ({
        mark,
        wait: i * STAGGER,
        aim: (i + 0.5) / marks.length,
      }));
      flights = [];
      age = 0;
      end = SPAN;
      cancelAnimationFrame(frame);
      last = performance.now();
      frame = requestAnimationFrame(run);
    },
    /** Lets what is still in the air fade out at once. */
    fadeOut() {
      cannons = [];
      end = Math.min(end, age + FADE);
    },
    clear,
  };
}
