export interface Point {
  x: number;
  y: number;
}

const SIDE_MARGIN = 50;
const TOP_MARGIN = 26;
const BOTTOM_MARGIN = 44;

/** The places of `count` seats around a table in a box, clockwise from the top centre. */
export function seatPoints(
  count: number,
  width: number,
  height: number,
): Point[] {
  const centreX = width / 2;
  const centreY = (TOP_MARGIN + height - BOTTOM_MARGIN) / 2;
  const radiusX = width / 2 - SIDE_MARGIN;
  const radiusY = (height - BOTTOM_MARGIN - TOP_MARGIN) / 2;
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * 2 * Math.PI - Math.PI / 2;
    return {
      x: Math.round(centreX + radiusX * Math.cos(angle)),
      y: Math.round(centreY + radiusY * Math.sin(angle)),
    };
  });
}
