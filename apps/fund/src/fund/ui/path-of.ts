/** The path of a line through points at `xs`, with a gap where a point has no height. */
export function pathOf(
  xs: readonly number[],
  ys: readonly (number | null)[],
): string {
  let path = "";
  let drawing = false;
  xs.forEach((x, index) => {
    const y = ys[index];
    if (y === null) {
      drawing = false;
      return;
    }
    path += `${drawing ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    drawing = true;
  });
  return path;
}
