import { setBindGroup } from "./set-bind-group.ts";
import type { EffectPass } from "./types.ts";

/**
 * Runs `draw` on the render pass of one `<canvas>` element. `begin` starts
 * the pass, which clears the canvas, and the canvas shows the result once the
 * pass is submitted. The pass begins only at the first call that draws
 * something, so a canvas with nothing to draw costs nothing. A canvas with
 * no pass keeps what it shows, so when `shown` says it shows something, it
 * still gets a pass with nothing drawn, which clears it. Returns whether the
 * canvas shows something now.
 *
 * @internal
 */
export function encodeCanvasPass(
  begin: () => GPURenderPassEncoder,
  shown: boolean,
  draw: (pass: EffectPass) => void,
) {
  const begun: { pass: GPURenderPassEncoder | null } = { pass: null };
  draw({
    draw(
      pipeline,
      group,
      vertexCount,
      instanceCount = 1,
      firstVertex = 0,
      firstInstance = 0,
    ) {
      if (vertexCount === 0 || instanceCount === 0) {
        return;
      }
      begun.pass ??= begin();
      begun.pass.setPipeline(pipeline);
      if (group !== null) {
        setBindGroup(begun.pass, group);
      }
      begun.pass.draw(vertexCount, instanceCount, firstVertex, firstInstance);
    },
  });
  const drawn = begun.pass !== null;
  if (begun.pass === null && shown) {
    begun.pass = begin();
  }
  begun.pass?.end();
  return drawn;
}
