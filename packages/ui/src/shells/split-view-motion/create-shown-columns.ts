import { SELECTOR } from "./is-view-stacked.ts";

/**
 * The content column as it last showed on the screen. A `ResizeObserver`
 * keeps it up to date, and each motion keeps the layout it plays to.
 */
interface ShownColumns {
  /** Where the inline-start edge of the content is at its place, measured from the view's. */
  readonly x: number;
  readonly width: number;
  /**
   * The padding at the block start of what the content page shows. It changes
   * with more than the width: a collapsed sidebar leaves its button over the
   * content, and the content can start below it.
   */
  readonly top: string | null;
}

function topOf(content: HTMLElement) {
  const padded = content
    .querySelector(SELECTOR.page("current"))
    ?.querySelector(SELECTOR.padded);
  return padded == null ? null : getComputedStyle(padded).paddingBlockStart;
}

/** The `ShownColumns` of `content`, from `box` (its box) when it is `slide` px from its place, in the view at `origin`. */
function columnsOf(
  content: HTMLElement,
  box: DOMRect,
  origin: DOMRect,
  slide: number,
): ShownColumns {
  return {
    x: box.left - origin.left - slide,
    width: box.width,
    top: topOf(content),
  };
}

/** @internal */
interface ShownColumnsWatch {
  readonly shown: ShownColumns | null;
  watch(content: HTMLElement | null): void;
  keep(content: HTMLElement, box: DOMRect, origin: DOMRect): ShownColumns;
  disconnect(): void;
}

/** @internal */
export function createShownColumns(
  view: HTMLElement,
  slideNow: () => number,
): ShownColumnsWatch {
  let shown: ShownColumns | null = null;
  let watched: HTMLElement | null = null;
  // A `ResizeObserver` callback runs after the layout of each frame, so
  // reading the layout in it costs nothing. In the commit of a change, the box
  // it kept is still the box that the screen showed.
  const observer =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => {
          remember();
        });
  watch(view.querySelector<HTMLElement>(SELECTOR.content));

  function remember() {
    const content = watched;
    if (content === null) return;
    if (!content.isConnected) {
      watch(view.querySelector<HTMLElement>(SELECTOR.content));
      return;
    }
    shown = columnsOf(
      content,
      content.getBoundingClientRect(),
      view.getBoundingClientRect(),
      slideNow(),
    );
  }

  function watch(content: HTMLElement | null) {
    if (content === watched) return;
    if (watched !== null) observer?.unobserve(watched);
    watched = content;
    shown = null;
    if (content !== null) observer?.observe(content);
  }

  return {
    get shown() {
      return shown;
    },
    watch,
    keep(content, box, origin) {
      const columns = columnsOf(content, box, origin, 0);
      shown = columns;
      return columns;
    },
    disconnect() {
      observer?.disconnect();
    },
  };
}
