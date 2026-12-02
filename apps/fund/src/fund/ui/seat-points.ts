export interface Point {
  x: number;
  y: number;
}

const SIDE_MARGIN = 50;
const TOP_MARGIN = 26;
const BOTTOM_MARGIN = 58;

/** The middle of the table that the seats stand around. */
export function tableCentre(width: number, height: number): Point {
  return { x: width / 2, y: (TOP_MARGIN + height - BOTTOM_MARGIN) / 2 };
}

/** The places of `count` seats around a table in a box, clockwise from the top centre. */
export function seatPoints(
  count: number,
  width: number,
  height: number,
): Point[] {
  const { x: centreX, y: centreY } = tableCentre(width, height);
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
