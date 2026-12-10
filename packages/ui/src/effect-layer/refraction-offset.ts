import { d, std } from "typegpu";

/**
 * The direction from the page to the effect layer's one light: up and to
 * the left, towards the viewer. Every effect that lights a surface uses
 * it, so that the effects on a page are lit from the same side.
 *
 * @internal
 */
export const TO_LIGHT = std.normalize(d.vec3f(-0.42, -0.66, 0.62));

/**
 * The offset in CSS px, from a point on the page to the point of the content
 * that the eye sees there. The eye looks straight down at a clear surface
 * with the unit normal `normal` and the index of refraction `index`, and the
 * content lies `depth` CSS px under the surface. The ray bends towards the
 * normal as it goes into the surface, so a tilted surface shows the content
 * from its high side, and a dome magnifies it. An effect reads its content
 * at the point plus this offset, such as with `contentAt`.
 *
 * @internal
 */
export const refractionOffset = (
  normal: d.v3f,
  depth: number,
  index: number,
) => {
  "use gpu";
  const sinTheta = std.min(std.length(normal.xy), 1);
  const theta = std.asin(sinTheta);
  const phi = std.asin(sinTheta / index);
  return normal.xy.mul(
    (-depth * std.tan(theta - phi)) / std.max(sinTheta, 1e-6),
  );
};
