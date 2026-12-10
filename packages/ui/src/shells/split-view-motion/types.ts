import type { SharedElement, SharedForm } from "../../motion/fly-shared.ts";

/**
 * An element that a Shared element shows in: an HTML element, or a part of
 * an SVG drawing, such as the line of a chart.
 *
 * @internal
 */
export type SplitViewMarkElement = SharedElement;

/**
 * How a Shared element flies.
 *
 * @internal
 */
export interface SplitViewFlightOptions {
  /**
   * `"cross"` cross-fades its two forms. `"dip"` fades it out most of the
   * way in the middle of its flight and back in as it lands, for a label
   * that rides along with a part that changes shape, such as the value at
   * the top of a chart.
   */
  readonly fade?: "cross" | "dip";
}

/**
 * What changed in the view, as the URL tells it: the content, the sidebar
 * and the detail.
 *
 * @internal
 */
export interface SplitViewChange {
  /** The content went one page deeper, came back one page, or showed another page at the same depth. */
  readonly content: "push" | "pop" | "swap" | null;
  /**
   * The role of the sidebar in a push or a pop, when the sidebar is a page of
   * the stack. `"back"`: a page of the content goes in or out over the
   * sidebar. `"front"`: the sidebar goes in or out over the content. `null`:
   * the sidebar plays no part.
   */
  readonly stackRoot: "front" | "back" | null;
  /**
   * Whether the page that a swap shows is one level deeper or shallower than
   * the page that leaves. The router delivers such a page after the depth has
   * changed, so the change is a swap. Beside the sidebar, the page then moves
   * as in a push or a pop.
   */
  readonly swapDepth: "push" | "pop" | null;
  /** The detail came in, went out, or showed other content. */
  readonly detail: "in" | "out" | "swap" | null;
  /** The user expanded the sidebar of the view, or collapsed it. */
  readonly sidebar: "in" | "out" | null;
}

/**
 * Where each Shared element shows before a change, read when a navigation
 * is about to change the DOM.
 *
 * @internal
 */
export interface SplitViewSnapshot {
  /** The boxes of the Shared elements, measured from the top-left corner of the view at `origin`. */
  readonly marks: ReadonlyMap<string, ShownMark>;
  /** Where the top-left corner of the view was in the viewport. */
  readonly origin: { readonly x: number; readonly y: number } | null;
}

/** @internal */
export interface ShownMark extends SharedForm {
  readonly options: SplitViewFlightOptions;
}

/**
 * Callbacks from the motion to the view: when the motion settles, and when it
 * draws a frame.
 *
 * @internal
 */
export interface SplitViewMotionEvents {
  /** Every motion up to `motion`, the one that played last, has stopped, so the view can drop what left. */
  onSettled: (motion: number) => void;
  /** The motion has drawn a frame, so the Shared elements may show at other places. */
  onFrame: () => void;
}

/**
 * A part of the motion, such as the push of a page or one flight.
 *
 * @internal
 */
export interface Part {
  /** Whether a value of the part still moves. */
  isMoving(): boolean;
  /** Stops the part and takes off every style it wrote. */
  drop(): void;
}

/**
 * The elements that each Shared element shows in, by name, with how each
 * flies.
 *
 * @internal
 */
export type SplitViewMarks = Map<
  string,
  Map<SplitViewMarkElement, SplitViewFlightOptions>
>;
