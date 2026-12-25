import {
  SpectrumInstance,
  spectrumLayout,
  spectrumThreadsLayout,
} from "../_generated/wgsl/layouts.ts";
import { spectrumThreadsWgsl } from "../_generated/wgsl/spectrum-threads.ts";
import { spectrumWgsl } from "../_generated/wgsl/spectrum.ts";
import { unit } from "../motion/mix.ts";
import { compileEffectShader } from "./compile-effect-shader.ts";
import { GPU_TEXTURE_USAGE, MAX_PIXEL_RATIO } from "./constants.ts";
import { createBinding } from "./create-binding.ts";
import { createInstancedDraw, QUAD_STRIP } from "./create-instanced-draw.ts";
import { createPackedBuffer } from "./create-packed-buffer.ts";
import { roleBits } from "./effect-roles.ts";
import { readTextColors, type TextColors } from "./read-text-colors.ts";
import { setBindGroup } from "./set-bind-group.ts";
import type { SpectrumInstance as SpectrumInstanceSource } from "./spectrum-layout.ts";
import {
  spectrumNow,
  spectrumRuns,
  type SpectrumRun,
} from "./spectrum-runs.ts";
import { SPECTRUM_LIFT, SPECTRUM_PAD } from "./spectrum.ts";
import type { Effect, EffectElementRecord, EffectInput } from "./types.ts";
import { WAIT_FADE } from "./wait-fade.ts";
import { waitingText } from "./waiting-text.stylex.ts";

const SPECTRUM_BIT = roleBits(["spectrum"]);

/** The clear texels between two texts in the texture of threads. */
const GAP = 2;
const THREADS_FORMAT = "rgba8unorm";
/** How much taller than its texts the texture of threads is, so that the next texts fit without a new one. */
const ROOM = 1.5;

type ImageOf = (text: EffectElementRecord) => object | undefined;

interface Shown {
  readonly elementIndex: number;
  readonly run: SpectrumRun;
  readonly from: EffectElementRecord;
  readonly to: EffectElementRecord | null;
  readonly toIndex: number;
}

/** What the effect read from the page when it first drew a text. */
interface Look {
  readonly image: object | undefined;
  readonly colors: TextColors;
  /** The seconds at which the effect first drew the text. */
  readonly drawnFrom: number;
}

type Place = readonly [number, number, number, number];

/** The threads of a text, made from one snapshot of it. */
interface Threads {
  readonly image: object | undefined;
  readonly place: Place;
}

/** How far the look of the waiting text has come, from 0 to 1, when it began to show at `from`. */
function waitAt({ waitsUntil }: SpectrumRun, from: number, now: number) {
  const shown = (at: number) => unit((at - from) / WAIT_FADE);
  return waitsUntil === null
    ? shown(now)
    : shown(waitsUntil) * (1 - unit((now - waitsUntil) / WAIT_FADE));
}

const NO_TEXT = { element: 0, size: [0, 0], threads: [0, 0, 0, 0] } as const;

/**
 * The effect behind `TextSwap`: a text that waits for its next words, or that
 * turns into them. It owns the content of both texts from the first frame
 * that has their snapshots. The component owns the time, so a text that this
 * effect cannot draw still comes to rest on the page.
 *
 * The threads of a text are its snapshot, drawn out along its lines. The
 * effect makes them again only when the snapshot changes.
 *
 * @internal
 */
export const spectrumEffect: Effect = {
  async setup({ device, colorTarget, requestFrame }) {
    const [spectrum, threadsPipeline] = await Promise.all([
      createInstancedDraw(device, spectrumWgsl, colorTarget),
      compileEffectShader(device, spectrumThreadsWgsl).render(
        { format: THREADS_FORMAT },
        QUAD_STRIP,
      ),
    ]);
    const buffer = createPackedBuffer(device, SpectrumInstance);
    let texture = createTexture(1, 1);
    let view = texture.createView();
    const threadsBinding = createBinding(device, spectrumThreadsLayout, () => ({
      spectrums: buffer.buffer,
    }));
    const binding = createBinding(device, spectrumLayout, () => ({
      spectrums: buffer.buffer,
      threads: view,
    }));
    const stopListening = spectrumRuns.onChange(requestFrame);
    let shown: Shown[] = [];
    let looks = new Map<SpectrumRun, Look>();
    let threads = new Map<Element, Threads>();
    /** The first free row of the texture. */
    let free = GAP;

    function createTexture(width: number, height: number) {
      return device.createTexture({
        label: "spectrumThreads",
        size: [width, height],
        format: THREADS_FORMAT,
        usage:
          GPU_TEXTURE_USAGE.TEXTURE_BINDING |
          GPU_TEXTURE_USAGE.RENDER_ATTACHMENT,
      });
    }

    function resize(width: number, height: number) {
      if (texture.width === width && texture.height === height) return;
      texture.destroy();
      texture = createTexture(width, height);
      view = texture.createView();
    }

    function forget() {
      looks = new Map();
      threads = new Map();
      resize(1, 1);
    }

    const placeAt = (top: number, down: number): Place => [
      SPECTRUM_PAD / texture.width,
      top / texture.height,
      1 / texture.width,
      down / texture.height,
    ];

    /** Places `texts` under the others. Returns false when they have no room there. */
    function append(texts: readonly EffectElementRecord[], imageOf: ImageOf) {
      const places = new Map<Element, Threads>();
      let top = free;
      for (const text of texts) {
        const tall = text.height * MAX_PIXEL_RATIO;
        if (
          text.width + 2 * SPECTRUM_PAD > texture.width ||
          top + tall + GAP > texture.height
        ) {
          return false;
        }
        places.set(text.element, {
          image: imageOf(text),
          place: placeAt(top, MAX_PIXEL_RATIO),
        });
        top += tall + GAP;
      }
      for (const [element, made] of places) threads.set(element, made);
      free = top;
      return true;
    }

    /** Places all `texts` in a texture with room for more. */
    function placeAll(texts: readonly EffectElementRecord[], imageOf: ImageOf) {
      const limit = device.limits.maxTextureDimension2D;
      const widest = Math.max(...texts.map((text) => text.width));
      const tall = texts.reduce((sum, text) => sum + text.height, 0);
      const gaps = (texts.length + 1) * GAP;
      const down = Math.min(MAX_PIXEL_RATIO, (limit - gaps) / tall);
      resize(
        Math.min(limit, Math.ceil(widest + 2 * SPECTRUM_PAD)),
        Math.min(limit, Math.ceil((tall * down + gaps) * ROOM)),
      );
      threads = new Map();
      free = GAP;
      for (const text of texts) {
        threads.set(text.element, {
          image: imageOf(text),
          place: placeAt(free, down),
        });
        free += text.height * down + GAP;
      }
    }

    return {
      update(encoder, frame) {
        const now = spectrumNow();
        shown = [];
        if (frame.reducedMotion) {
          forget();
          return false;
        }
        const indexes = new Map<Element, number>();
        for (const [index, { element, roles }] of frame.elements.entries()) {
          if ((roles & SPECTRUM_BIT) !== 0) indexes.set(element, index);
        }
        const { viewport } = frame;
        let isSeen = false;
        for (const [element, index] of indexes) {
          const run = spectrumRuns.get(element);
          if (run === undefined) continue;
          const from = frame.elements[index];
          if (!frame.drawContent(from, "own")) continue;
          // A scroll and a first snapshot ask for a frame by themselves.
          isSeen ||=
            from.y + from.height + SPECTRUM_LIFT > viewport.y &&
            from.y - SPECTRUM_LIFT < viewport.y + viewport.height;
          const toIndex = run.to === null ? undefined : indexes.get(run.to);
          let to = toIndex === undefined ? null : frame.elements[toIndex];
          if (to !== null && frame.contentImage(to) === undefined) to = null;
          if (to !== null) {
            if (run.startsAt === null) run.onReady();
            frame.drawContent(to, "own");
          }
          shown.push({
            elementIndex: index,
            run,
            from,
            to,
            toIndex: toIndex ?? 0,
          });
        }
        if (shown.length === 0) {
          forget();
          return false;
        }

        const shownLooks = shown.map(({ run, from }): Look => {
          const known = looks.get(run);
          const image = frame.contentImage(from);
          if (known !== undefined && known.image === image) return known;
          return {
            image,
            colors: readTextColors(
              from.element,
              frame.scopes[from.scopeIndex].backdrop,
            ),
            drawnFrom: known?.drawnFrom ?? now,
          };
        });
        looks = new Map(shown.map(({ run }, i) => [run, shownLooks[i]]));

        const texts = shown.flatMap(({ from, to }) =>
          to === null ? [from] : [from, to],
        );
        const shownTexts = new Set(texts.map(({ element }) => element));
        for (const element of threads.keys()) {
          if (!shownTexts.has(element)) threads.delete(element);
        }
        const isStale = (text: EffectElementRecord | null) =>
          text !== null &&
          threads.get(text.element)?.image !== frame.contentImage(text);
        const quads = (isNeeded: typeof isStale) =>
          shown.flatMap(({ from, to }, index) => [
            ...(isNeeded(from) ? [2 * index] : []),
            ...(isNeeded(to) ? [2 * index + 1] : []),
          ]);
        let drawn = quads(isStale);
        const isPacked =
          drawn.length === 0 ||
          append(texts.filter(isStale), frame.contentImage);
        if (!isPacked) {
          placeAll(texts, frame.contentImage);
          drawn = quads((text) => text !== null);
        }
        const textOf = (record: EffectElementRecord | null, index: number) =>
          record === null
            ? NO_TEXT
            : {
                element: index,
                size: [record.width, record.height] as const,
                threads: threads.get(record.element)?.place ?? NO_TEXT.threads,
              };
        const instances: EffectInput<typeof SpectrumInstanceSource>[] =
          shown.map(({ elementIndex, run, from, to, toIndex }, index) => {
            const { colors, drawnFrom } = shownLooks[index];
            const top = Math.max(from.y, frame.viewport.y);
            const bottom = Math.min(
              from.y + from.height,
              frame.viewport.y + frame.viewport.height,
            );
            const { waitsFrom } = run;
            return {
              leaving: textOf(from, elementIndex),
              arriving: textOf(to, toIndex),
              paper: colors.paper,
              ink: colors.ink,
              span: [top - from.y, Math.max(1, bottom - top)],
              rest:
                waitsFrom === null
                  ? 1
                  : 1 - (1 - waitingText.ink) * waitAt(run, waitsFrom, now),
              hunt:
                waitsFrom === null
                  ? 0
                  : waitAt(run, Math.max(drawnFrom, waitsFrom), now),
              since: run.startsAt === null ? -1 : now - run.startsAt,
              sweep: run.sweep,
            };
          });
        buffer.write(instances);

        if (drawn.length > 0) {
          const pass = encoder.beginRenderPass({
            label: "spectrumThreads",
            colorAttachments: [
              {
                view,
                clearValue: { r: 0, g: 0, b: 0, a: 0 },
                loadOp: isPacked ? "load" : "clear",
                storeOp: "store",
              },
            ],
          });
          pass.setPipeline(threadsPipeline);
          setBindGroup(pass, frame.pageBindGroup);
          setBindGroup(pass, threadsBinding());
          for (const quad of drawn) pass.draw(4, 1, 0, quad);
          pass.end();
        }
        return isSeen;
      },
      draw(pass, target) {
        spectrum.draw(pass, target, shown, binding);
      },
      destroy() {
        stopListening();
        buffer.destroy();
        texture.destroy();
      },
    };
  },
};
