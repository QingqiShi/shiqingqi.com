/**
 * One page of a column: what the column showed for one key. `motion` is
 * the motion that made it leave, or 0.
 *
 * @internal
 */
export interface SplitViewPage<Column> {
  readonly key: string;
  readonly column: Column;
  /** Whether the page has a way back to a page under it. */
  readonly deep: boolean;
  readonly motion: number;
  /**
   * What the page showed as it left, when that was not its own content: the
   * skeleton of a wait, nothing yet, or a copy of the DOM that another view left.
   */
  readonly leftAs?: "skeleton" | "blank" | "copy";
}

/**
 * The pages a column holds: the page it shows, the page under it that a
 * swipe back or a pop shows again, and a page that leaves while a motion
 * runs.
 *
 * @internal
 */
export interface SplitViewPages<Column> {
  readonly under: SplitViewPage<Column> | null;
  readonly current: SplitViewPage<Column>;
  readonly leaving: SplitViewPage<Column> | null;
}

/**
 * The pages once the column shows `next`, and the change that got it there:
 * one page deeper (`"push"`), back one page (`"pop"`), or to another page
 * at the same depth (`"swap"`). A push keeps the page it leaves under the
 * new one. A pop shows the page under again, when `next` is that page. The
 * page that leaves gets `motion`.
 *
 * @internal
 */
export function followPage<Column>(
  pages: SplitViewPages<Column>,
  next: SplitViewPage<Column>,
): { pages: SplitViewPages<Column>; change: "push" | "pop" | "swap" | null } {
  const { under, current, leaving } = pages;
  if (next.key === current.key) {
    return { pages: { under, current: next, leaving }, change: null };
  }
  const left = { ...current, motion: next.motion };
  const stillLeaving = leaving?.key === next.key ? null : leaving;
  if (next.deep && !current.deep) {
    return {
      pages: { under: current, current: next, leaving: stillLeaving },
      change: "push",
    };
  }
  if (!next.deep && current.deep) {
    return {
      pages: {
        under: null,
        current: next,
        leaving: left,
      },
      change: "pop",
    };
  }
  return {
    pages: {
      under: under?.key === next.key ? null : under,
      current: next,
      leaving: left,
    },
    change: "swap",
  };
}

/**
 * The pages once the column shows `next`, when the router owns the content.
 * The column keeps no page under the new one, because that page would show
 * the new content too. The page that leaves gets `motion`, and `leftAs` says
 * what it showed when that was not its content.
 *
 * @internal
 */
export function replacePage<Column>(
  { current }: SplitViewPages<Column>,
  next: SplitViewPage<Column>,
  leftAs?: "skeleton" | "blank",
): SplitViewPages<Column> {
  return {
    under: null,
    current: next,
    leaving: { ...current, motion: next.motion, leftAs },
  };
}

/**
 * The pages once every motion up to `motion` has ended. A page that left in
 * one of those motions is dropped.
 *
 * @internal
 */
export function settlePages<Column>(
  pages: SplitViewPages<Column>,
  motion: number,
): SplitViewPages<Column> {
  if (pages.leaving === null || pages.leaving.motion > motion) return pages;
  return { ...pages, leaving: null };
}
