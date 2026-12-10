import { isRendered } from "../../focus/is-rendered.ts";

/**
 * The data attributes that tell the motion which element is which.
 *
 * @internal
 */
export const SELECTOR = {
  content: ':scope > * > [data-split-view-column="content"]',
  detail: ':scope > * > [data-split-view-column="detail"]',
  sidebar: ":scope > * > [data-split-view-sidebar]",
  /** In a page: the box that pads what the page shows. */
  padded: "[data-split-view-padded]",
  /** In the sidebar: the button that collapses it, when the view has its own. */
  toggle: ":scope > [data-split-view-toggle]",
  /** In the sidebar: the space reserved for that button at the end of the `header`. */
  toggleRoom: "[data-split-view-toggle-room]",
  stackRoot:
    ":scope > * > [data-split-view-sidebar] > [data-split-view-pages] > [data-split-view-stack]",
  page: (role: "under" | "current" | "leaving") =>
    `:scope > [data-split-view-pages] > [data-split-view-page="${role}"]`,
} as const;

/**
 * The width of a view, in rem, below which the content fills it, as on a phone.
 *
 * @internal
 */
export const STACKED_BELOW_REM = 30;
/**
 * The width of a view, in rem, below which the full sidebar does not fit beside
 * the content. A sidebar that is a page of the stack has no other form, so
 * the view stacks up to this width. It is the same width as
 * `splitViewQueries.contentBesideSidebar`.
 *
 * @internal
 */
export const STACK_PAGE_BELOW_REM = 48;

/**
 * Converts `px` to rem, using the font size of the root element.
 *
 * @internal
 */
export function pxToRem(px: number) {
  const rem = Number.parseFloat(
    getComputedStyle(document.documentElement).fontSize,
  );
  return px / (rem || 16);
}

/**
 * Whether the content fills the view, as on a phone. It reads the layout.
 *
 * @internal
 */
export function isViewStacked(view: HTMLElement) {
  if (view.dataset.splitViewStacked !== undefined) return true;
  const stackedBelow =
    view.querySelector(SELECTOR.stackRoot) === null
      ? STACKED_BELOW_REM
      : STACK_PAGE_BELOW_REM;
  return pxToRem(view.getBoundingClientRect().width) < stackedBelow;
}

/** @internal */
export function isShown(element: Element) {
  if (!element.isConnected) return false;
  if (element.closest("[data-split-view-leaving]") !== null) return false;
  const visible =
    typeof element.checkVisibility === "function"
      ? element.checkVisibility({ visibilityProperty: true })
      : isRendered(element, { visibilityProperty: true });
  if (!visible) return false;
  const { width, height } = element.getBoundingClientRect();
  return width > 0 && height > 0;
}
