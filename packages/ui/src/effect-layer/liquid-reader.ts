import type { MeasureContext } from "./create-element-tracker.ts";
import { finiteOr } from "./effect-setting-defaults.ts";
import {
  LIQUID_INDICATOR,
  LIQUID_SEGMENT,
  LIQUID_VERTICAL,
} from "./liquid-indicator.ts";
import type { TrackRing } from "./liquid-instance-value.ts";
import type { EffectColor } from "./parse-css-color.ts";
import {
  readCornerExponent,
  readFill,
  resolveCornerRadii,
  type ElementBox,
} from "./read-element-box.ts";
import type { RoleReader } from "./read-roles.ts";

const px = (value: string) => finiteOr(Number.parseFloat(value), 0);

/**
 * Where the liquid rests: a pill around `target`, with a straight part
 * `2 × span` long, in rest radii.
 *
 * @internal
 */
export interface Pill {
  readonly target: number;
  readonly span: number;
}

/**
 * A control the liquid draws in, read from the page. A Switch's thumb is
 * an indicator with two stops: its off end and its on end.
 *
 * @internal
 */
export interface LiquidControl {
  /** The rest radius in CSS px. */
  readonly radius: number;
  /**
   * The centre of the rest circle at the start of the track, measured from
   * the top-left corner of the control's box.
   */
  readonly originX: number;
  readonly originY: number;
  /** How far the liquid can go along the track, in rest radii. */
  readonly travel: number;
  /** Where the liquid rests at each position, in track space. */
  readonly stops: readonly Pill[];
  /** The selected surface's colour, and the fill of the track under it at rest. */
  readonly color: EffectColor;
  readonly under: EffectColor;
  /** The fills the track goes from and to as the on fill rises through it, or `null` for none. */
  readonly fill: { readonly off: EffectColor; readonly on: EffectColor } | null;
  /** The ring inside the track's edge, off and on, which changes with the fill, or `null` for none. */
  readonly ring: TrackRing | null;
  /** The corners of the rest shape, when they are not a pill's. */
  readonly corner?: { readonly radius: number; readonly exponent: number };
  /**
   * Whether the selected surface is a Switch's thumb. If not, it is an
   * indicator that the track shows through.
   */
  readonly thumb: boolean;
  /** The selected surface's own edge, as `LiquidInstanceRecord.edge` takes it. */
  readonly edge: Edge;
  /** How far the liquid's surface swells past its rest shape, in CSS px. */
  readonly spread: number;
  /**
   * Whether the track runs down the page, as `LiquidInstanceRecord.vertical`
   * describes, rather than along it.
   */
  readonly vertical?: boolean;
  /**
   * The element of each stop, whose content the liquid can own, as
   * `EffectFrame.drawContent` takes its parts. A Switch has none.
   */
  readonly segments?: readonly Element[];
}

/**
 * The opacity of a selected surface's ring, of its two shadows, and of its
 * inset ring.
 *
 * @internal
 */
type Edge = readonly [number, number, number, number];

/**
 * The edge of a Switch's thumb at rest. The thumb's shadow changes on hover,
 * with a transition, so the effect does not read it from the thumb.
 */
const THUMB_EDGE: Edge = [0.06, 0.18, 0.12, 0];

const COLOR_FUNCTION = /[a-z-]+\([^)]*\)/i;

/**
 * The edge from a computed `box-shadow`: the opacity of its first three
 * outer shadows, a ring and two shadows, and of its first inset shadow, a
 * ring. `none` gives all zeros.
 *
 * @internal
 */
export function readEdge(boxShadow: string): Edge {
  const outer: number[] = [];
  const inset: number[] = [];
  for (const shadow of boxShadow.split(/,(?![^(]*\))/)) {
    const color = COLOR_FUNCTION.exec(shadow)?.[0];
    const opacity = color === undefined ? 0 : readFill(color)[3];
    (/\binset\b/.test(shadow) ? inset : outer).push(opacity);
  }
  return [
    outer.at(0) ?? 0,
    outer.at(1) ?? 0,
    outer.at(2) ?? 0,
    inset.at(0) ?? 0,
  ];
}

const LENGTH = /-?\d*\.?\d+px/g;

/**
 * The colour and the width of the first inset ring in a computed
 * `box-shadow`: an inset shadow with no offset and no blur. `null` when
 * there is none.
 *
 * @internal
 */
export function readInsetRing(
  boxShadow: string,
): { readonly color: EffectColor; readonly width: number } | null {
  for (const shadow of boxShadow.split(/,(?![^(]*\))/)) {
    if (!/\binset\b/.test(shadow)) {
      continue;
    }
    const color = COLOR_FUNCTION.exec(shadow)?.[0];
    const lengths = (
      shadow.replace(COLOR_FUNCTION, "").match(LENGTH) ?? []
    ).map(px);
    const spread = lengths.at(3) ?? 0;
    if (color !== undefined && lengths.slice(0, 3).every((l) => l === 0)) {
      return spread > 0 ? { color: readFill(color), width: spread } : null;
    }
  }
  return null;
}

/**
 * Reads a Switch. The thumb comes from its `::before` and its own style.
 * The fill that the track takes when it toggles is the colour of its
 * `::after`. The ring inside the track's edge is its first inset shadow, and
 * the ring that it takes when it toggles is the border colour of its
 * `::after`. The Switch's own fill and ring are those of its current state,
 * and the ones of its `::after` are those of the other state. A disabled
 * Switch keeps its own dimmed thumb, so the result is `null` for it.
 */
function readThumb(
  element: Element,
  box: ElementBox,
  { styleOf }: MeasureContext,
): LiquidControl | null {
  const thumb = getComputedStyle(element, "::before");
  const own = styleOf(element);
  const diameter = Number.parseFloat(thumb.width);
  if (
    !(diameter > 0) ||
    finiteOr(Number.parseFloat(own.opacity), 1) < 1 ||
    element.matches(":disabled")
  ) {
    return null;
  }
  const radius = diameter / 2;
  const travel = Math.max(0, box.width - box.height) / radius;
  const fill = readFill(own.backgroundColor);
  const afterStyle = getComputedStyle(element, "::after");
  const after = readFill(afterStyle.color);
  const other = after[3] > 0 ? after : fill;
  const on = element.matches(":checked");
  const ring = readInsetRing(own.boxShadow);
  const otherRing =
    after[3] > 0 ? readFill(afterStyle.borderTopColor) : ring?.color;
  return {
    radius,
    originX: box.height / 2,
    originY: box.height / 2,
    travel,
    stops: [
      { target: 0, span: 0 },
      { target: travel, span: 0 },
    ],
    color: readFill(thumb.backgroundColor),
    under: fill,
    fill: on ? { off: other, on: fill } : { off: fill, on: other },
    ring:
      ring === null || otherRing === undefined
        ? null
        : {
            off: on ? otherRing : ring.color,
            on: on ? ring.color : otherRing,
            width: ring.width,
          },
    thumb: true,
    edge: THUMB_EDGE,
    spread: px(own.paddingTop),
  };
}

const segmentsOf = (element: Element) =>
  element.querySelectorAll(`[${LIQUID_SEGMENT}]`);

/**
 * Reads a segmented control: one stop for each segment marked with
 * `LIQUID_SEGMENT`, each a pill as long as its segment, and the indicator's
 * look from the element marked with `LIQUID_INDICATOR`. On a track marked
 * with `LIQUID_VERTICAL` the stops run down the track, and each pill is as
 * long as its segment is tall.
 */
function readSegments(
  element: Element,
  box: ElementBox,
  { styleOf, rectOf }: MeasureContext,
): LiquidControl | null {
  const indicator = element.querySelector(`[${LIQUID_INDICATOR}]`);
  const vertical = element.hasAttribute(LIQUID_VERTICAL);
  // A vertical track is read in the frame that `liquidShader` uses, the page
  // mirrored across the diagonal, so the code below handles only the
  // horizontal case.
  const frame = vertical ? turn : (rect: Box) => rect;
  const side = vertical ? TURNED_SIDES : SIDES;
  const segments = [...segmentsOf(element)];
  const boxes = segments.map((segment) => frame(rectOf(segment)));
  const first = boxes.at(0);
  const radius = (first?.height ?? 0) / 2;
  if (first === undefined || indicator === null || !(radius > 0)) {
    return null;
  }
  const own = styleOf(element);
  const look = styleOf(indicator);
  const track = frame({
    left: box.x,
    right: box.x + box.width,
    top: box.y,
    bottom: box.y + box.height,
    width: box.width,
    height: box.height,
  });
  const left =
    track.left +
    px(own[`border${side.left}Width`]) +
    px(own[`padding${side.left}`]);
  const right =
    track.right -
    px(own[`border${side.right}Width`]) -
    px(own[`padding${side.right}`]);
  // The top-right corner in the frame is the indicator's bottom-left.
  const corners = vertical
    ? ([
        look.borderTopLeftRadius,
        look.borderBottomLeftRadius,
        look.borderBottomRightRadius,
        look.borderTopRightRadius,
      ] as const)
    : ([
        look.borderTopLeftRadius,
        look.borderTopRightRadius,
        look.borderBottomRightRadius,
        look.borderBottomLeftRadius,
      ] as const);
  const along = left + radius;
  const across = first.top + radius;
  return {
    radius,
    originX: (vertical ? across : along) - box.x,
    originY: (vertical ? along : across) - box.y,
    travel: Math.max(0, (right - left) / radius - 2),
    stops: boxes.map((segment) => {
      const start = (segment.left - left) / radius;
      const end = Math.max(start, (segment.right - left) / radius - 2);
      return { target: (start + end) / 2, span: (end - start) / 2 };
    }),
    color: readFill(look.backgroundColor),
    under: readFill(own.backgroundColor),
    fill: null,
    ring: null,
    corner: {
      radius: resolveCornerRadii(first.width, first.height, corners)[0],
      exponent: readCornerExponent(
        look.getPropertyValue("corner-top-left-shape"),
      ),
    },
    thumb: false,
    edge: readEdge(look.boxShadow),
    spread: px(own[`padding${side.top}`]),
    vertical,
    segments,
  };
}

type Box = Pick<
  DOMRectReadOnly,
  "left" | "right" | "top" | "bottom" | "width" | "height"
>;

/** `rect` mirrored over the diagonal through the origin. */
function turn(rect: Box): Box {
  return {
    left: rect.top,
    right: rect.bottom,
    top: rect.left,
    bottom: rect.right,
    width: rect.height,
    height: rect.width,
  };
}

const SIDES = { left: "Left", right: "Right", top: "Top" } as const;
/** The sides of the page that `turn` puts at each side of the frame. */
const TURNED_SIDES = { left: "Top", right: "Bottom", top: "Left" } as const;

/**
 * Reads a segmented control, or else a Switch, or gives `null` when the
 * liquid can draw in neither. A segment can change size in a track whose own
 * box stays the same, so the tracker observes each segment too.
 *
 * @internal
 */
export const liquidReader: RoleReader<LiquidControl | null> = {
  read: (element, box, context) =>
    readSegments(element, box, context) ?? readThumb(element, box, context),
  observe: segmentsOf,
};
