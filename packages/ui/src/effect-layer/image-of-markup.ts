/**
 * `markup` as an SVG image of `width` by `height` px. It rejects when the
 * browser cannot decode it.
 *
 * @internal
 */
export async function imageOfMarkup(
  markup: Element,
  width: number,
  height: number,
) {
  const content = new XMLSerializer().serializeToString(markup);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}"><foreignObject x="0" y="0" width="100%" height="100%">${content}</foreignObject></svg>`;
  const image = new Image();
  // A blob: URL taints the canvas in Chromium and WebKit, and WebGPU cannot
  // copy a tainted canvas. A data: URL does not taint it.
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  return image;
}
