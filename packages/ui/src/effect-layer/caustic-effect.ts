import { causticRaysWgsl } from "../_generated/wgsl/caustic-rays.ts";
import { causticWgsl } from "../_generated/wgsl/caustic.ts";
import {
  Caustic,
  causticLayout,
  causticRaysLayout,
} from "../_generated/wgsl/layouts.ts";
import { CAUSTIC, CAUSTIC_REST, causticAt, causticInset } from "./caustic.ts";
import { compileEffectShader } from "./compile-effect-shader.ts";
import { GPU_BUFFER_USAGE, GPU_TEXTURE_USAGE } from "./constants.ts";
import { createBinding } from "./create-binding.ts";
import { QUAD_STRIP } from "./create-instanced-draw.ts";
import { createUniformBuffer } from "./create-uniform-buffer.ts";
import { roleBits } from "./effect-roles.ts";
import { isLightBackdrop, shownOver } from "./ripple-color.ts";
import { setBindGroup } from "./set-bind-group.ts";
import type { Effect, EffectElementRecord, EffectFrame } from "./types.ts";

const CAUSTIC_BIT = roleBits(["caustic"]);

// Bright lines gather many times the light of the surface around them.
const LIGHT_FORMAT = "rgba16float";
const ADD: GPUBlendState = {
  color: { srcFactor: "one", dstFactor: "one" },
  alpha: { srcFactor: "one", dstFactor: "one" },
};

/** Whether the element is on the screen, or a scroll by one screen brings it there. */
function isNear(
  { y, height }: EffectElementRecord,
  viewport: EffectFrame["viewport"],
) {
  return (
    y < viewport.y + 2 * viewport.height &&
    y + height > viewport.y - viewport.height
  );
}

/** How far `cell` of `count` cells is from the middle of the sheet at the least, in half axes of the rim. */
function reachOf(cell: number, count: number, axis: 0 | 1) {
  const middle = Math.abs(((cell + 0.5) / count) * 2 - 1);
  // Each wavelength moves the grid by up to half a cell.
  const nearest = Math.max(0, middle - 2 / count);
  return (nearest * CAUSTIC.sheet[axis]) / CAUSTIC.rim[axis];
}

/** Two triangles for each cell of the glass that lets light through. */
function gridIndices() {
  const { columns, rows } = CAUSTIC;
  const indices: number[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const reach = Math.hypot(
        reachOf(column, columns, 0),
        reachOf(row, rows, 1),
      );
      if (reach >= 1) continue;
      const top = row * (columns + 1) + column;
      const bottom = top + columns + 1;
      indices.push(top, top + 1, bottom, bottom, top + 1, bottom + 1);
    }
  }
  return new Uint16Array(indices);
}

/**
 * The effect behind `useCaustic`. For each element, it sends a grid of rays
 * through a sheet of glass that never shows, once for each wavelength, and
 * adds them up where they land. Light gathers into bright lines where the
 * grid folds over itself. It sends them again only while the light moves.
 *
 * @internal
 */
export const causticEffect: Effect = {
  async setup({ device, colorTarget }) {
    const [rays, surface] = await Promise.all([
      compileEffectShader(device, causticRaysWgsl).render({
        format: LIGHT_FORMAT,
        blend: ADD,
      }),
      compileEffectShader(device, causticWgsl).render(colorTarget, QUAD_STRIP),
    ]);
    const indices = gridIndices();
    const indexCount = indices.length;
    const grid = device.createBuffer({
      label: "causticGrid",
      size: indices.byteLength,
      usage: GPU_BUFFER_USAGE.INDEX | GPU_BUFFER_USAGE.COPY_DST,
    });
    device.queue.writeBuffer(grid, 0, indices);

    function createTarget(width: number, height: number) {
      const texture = device.createTexture({
        label: "causticLight",
        size: [width, height],
        format: LIGHT_FORMAT,
        usage:
          GPU_TEXTURE_USAGE.TEXTURE_BINDING |
          GPU_TEXTURE_USAGE.RENDER_ATTACHMENT,
      });
      return { texture, view: texture.createView() };
    }

    function createLight(startsAt: number) {
      const uniform = createUniformBuffer(device, Caustic);
      let light = createTarget(1, 1);
      let drawn = "";
      const raysBinding = createBinding(device, causticRaysLayout, () => ({
        caustic: uniform,
      }));

      return {
        startsAt,
        binding: createBinding(device, causticLayout, () => ({
          caustic: uniform,
          light: light.view,
        })),
        cast(
          encoder: GPUCommandEncoder,
          index: number,
          { width, height }: EffectElementRecord,
          paper: readonly [number, number, number],
          { phase, power }: { phase: number; power: number },
        ) {
          const unit = height * CAUSTIC.unit;
          uniform.write({
            size: [width, height],
            centre: [
              width - unit * causticInset(width, height),
              height * CAUSTIC.top,
            ],
            paper,
            element: index,
            phase,
            power,
            dark: isLightBackdrop(paper) ? 0 : 1,
          });
          const shape = `${String(width)} ${String(height)} ${String(phase)}`;
          if (shape === drawn) return;
          drawn = shape;
          const columns = Math.max(1, Math.round(width * CAUSTIC.density));
          const rows = Math.max(1, Math.round(height * CAUSTIC.density));
          if (
            light.texture.width !== columns ||
            light.texture.height !== rows
          ) {
            light.texture.destroy();
            light = createTarget(columns, rows);
          }
          const pass = encoder.beginRenderPass({
            label: "causticRays",
            colorAttachments: [
              {
                view: light.view,
                clearValue: { r: 0, g: 0, b: 0, a: 0 },
                loadOp: "clear",
                storeOp: "store",
              },
            ],
          });
          pass.setPipeline(rays);
          setBindGroup(pass, raysBinding());
          pass.setIndexBuffer(grid, "uint16");
          pass.drawIndexed(indexCount, CAUSTIC.wavelengths);
          pass.end();
        },
        destroy() {
          uniform.destroy();
          light.texture.destroy();
        },
      };
    }

    type Light = ReturnType<typeof createLight>;
    const lights = new Map<number, Light>();
    /** The lights of this frame, by the index of their element. */
    const shown = new Map<number, Light>();

    return {
      update(encoder, frame: EffectFrame) {
        const kept = new Set<number>();
        shown.clear();
        let isMoving = false;
        for (const [index, record] of frame.elements.entries()) {
          if ((record.roles & CAUSTIC_BIT) === 0) continue;
          kept.add(record.id);
          if (!isNear(record, frame.viewport)) continue;
          if (!frame.drawContent(record, "cover")) continue;
          let light = lights.get(record.id);
          if (light === undefined) {
            light = createLight(frame.time);
            lights.set(record.id, light);
          }
          shown.set(index, light);
          const now = frame.reducedMotion
            ? CAUSTIC_REST
            : causticAt(frame.time - light.startsAt);
          light.cast(
            encoder,
            index,
            record,
            shownOver(record.fill, frame.scopes[record.scopeIndex].backdrop),
            now,
          );
          isMoving ||= !now.isResting;
        }
        for (const [id, light] of lights) {
          if (kept.has(id)) continue;
          light.destroy();
          lights.delete(id);
        }
        return isMoving;
      },
      draw(pass, { firstElement, elementCount }) {
        for (const [index, { binding }] of shown) {
          if (index >= firstElement && index < firstElement + elementCount) {
            pass.draw(surface, binding(), 4);
          }
        }
      },
      destroy() {
        for (const light of lights.values()) light.destroy();
        grid.destroy();
      },
    };
  },
};
