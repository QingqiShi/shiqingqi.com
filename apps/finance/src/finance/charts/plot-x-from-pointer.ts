/**
 * The plot x that the pointer at `x` reads. The plot is `width` pixels wide,
 * with its first point at 0 and its last at `width`. When the plot bleeds
 * `bleed` pixels past the page on a side, the part inside the page maps onto
 * the whole plot, so a finger at the page's edge reads the first or last
 * point. With no bleed, `x` is clamped to the plot.
 */
export function plotXFromPointer(
  x: number,
  width: number,
  bleed: { left: number; right: number },
) {
  const start = bleed.left;
  const end = width - bleed.right;
  const reach = end > start ? ((x - start) / (end - start)) * width : x;
  return Math.min(Math.max(reach, 0), width);
}
