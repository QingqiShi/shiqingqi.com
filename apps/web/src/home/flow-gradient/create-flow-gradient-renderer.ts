import { createGlProgram, type UniformValue } from "./create-gl-program";
import { createRenderTarget } from "./create-render-target";
import { createTouch } from "./create-touch";
import fieldSource from "./field.glsl";
import glassSource from "./glass.glsl";
import pageSource from "./page.glsl";
import raysFragmentSource from "./rays.frag.glsl";
import raysVertexSource from "./rays.vert.glsl";
import type { FlowFrame, FlowRenderer } from "./run-flow-gradient";

const FIELD_CELL = 6;
const LIGHT_DENSITY = 1.25;
/** The light plays in the top of a tall canvas, above and beside the headline. */
const STAGE_HEIGHT = 560;

/** The glass as a grid of points, and the wavelengths that cross each one. */
const DETAIL = {
  narrow: { columns: 160, rows: 110, waves: 14 },
  wide: { columns: 300, rows: 180, waves: 20 },
};

/** Fills the bound buffer with the grid, and returns its number of corners. */
function uploadGrid(gl: WebGL2RenderingContext, columns: number, rows: number) {
  const indices = new Uint32Array(columns * rows * 6);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const top = y * (columns + 1) + x;
      const bottom = top + columns + 1;
      indices.set(
        [top, top + 1, bottom, bottom, top + 1, bottom + 1],
        (y * columns + x) * 6,
      );
    }
  }
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  return indices.length;
}

/**
 * Draws the caustic: the light that a sheet of moving glass, which is never
 * shown, throws on the page. It sends a grid of rays through the glass for each
 * wavelength and adds them up where they land. Light gathers into bright lines
 * where the grid folds over itself.
 *
 * It returns `undefined` when the browser cannot compile the shaders.
 */
export function createFlowGradientRenderer(
  gl: WebGL2RenderingContext,
): FlowRenderer | undefined {
  const canAddLight = Boolean(
    gl.getExtension("EXT_color_buffer_float") ??
    gl.getExtension("EXT_color_buffer_half_float"),
  );
  const fieldProgram = createGlProgram(gl, fieldSource);
  const glassProgram = createGlProgram(gl, glassSource);
  const raysProgram = createGlProgram(gl, raysFragmentSource, raysVertexSource);
  const pageProgram = createGlProgram(gl, pageSource);
  if (!fieldProgram || !glassProgram || !raysProgram || !pageProgram) return;

  // Without float targets the light stays black, and the field shows alone.
  const format = canAddLight ? "half-float" : "bytes";
  const field = createRenderTarget(gl, format);
  const glass = createRenderTarget(gl, format);
  const light = createRenderTarget(gl, format, 4);
  const touch = createTouch();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  let detail: (typeof DETAIL)[keyof typeof DETAIL] | undefined;
  let cornerCount = 0;

  const bind = (unit: number, texture: WebGLTexture) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    return { texture: unit };
  };
  const cover = () => {
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  return {
    render(frame: FlowFrame) {
      const { width, height, density, time, colors, isDark } = frame;
      const isWide = width >= 768;
      const nextDetail = isWide ? DETAIL.wide : DETAIL.narrow;
      if (detail !== nextDetail) {
        detail = nextDetail;
        cornerCount = uploadGrid(gl, detail.columns, detail.rows);
        glass.resize(detail.columns + 1, detail.rows + 1);
      }
      const lightDensity = Math.min(density, LIGHT_DENSITY);
      field.resize(width / FIELD_CELL, height / FIELD_CELL);
      light.resize(width * lightDensity, height * lightDensity);

      const size = [width, height];
      const stage = Math.max(Math.min(height, STAGE_HEIGHT), height * 0.86);
      gl.disable(gl.BLEND);
      field.begin();
      fieldProgram.use({
        u_size: size,
        u_target: [field.width, field.height],
        u_time: time,
        u_scale: isWide ? 1 + (width / 768 - 1) * 0.5 : 1,
        u_colorTop: colors.top,
        u_colorBottom: colors.bottom,
        u_colorAltTop: colors.altTop,
        u_colorAltBottom: colors.altBottom,
      });
      cover();

      if (canAddLight) {
        const { finger, rings } = touch.update(
          { width, stage, pointer: frame.pointer },
          frame.seconds,
        );
        const sheet: Record<string, UniformValue> = {
          u_size: size,
          u_time: time,
          u_grid: [detail.columns, detail.rows],
          u_unit: isWide
            ? Math.min(Math.max(width * 0.27, 300), 520)
            : stage * 0.62,
          u_center: [
            width * (isWide ? 0.66 : 0.6),
            stage * (isWide ? 0.08 : 0.1),
          ],
        };
        glass.begin();
        glassProgram.use({
          ...sheet,
          u_finger: finger,
          "u_rings[0]": rings[0],
          "u_rings[1]": rings[1],
        });
        cover();

        light.begin();
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        raysProgram.use({
          ...sheet,
          u_glass: bind(0, glass.texture),
          u_waves: detail.waves,
          u_depth: 0.62 + 0.1 * Math.sin(time * 0.37),
          u_density: lightDensity,
        });
        gl.drawElementsInstanced(
          gl.TRIANGLES,
          cornerCount,
          gl.UNSIGNED_INT,
          0,
          detail.waves,
        );
        gl.disable(gl.BLEND);
        light.end();
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
      pageProgram.use({
        u_light: bind(0, light.texture),
        u_field: bind(1, field.texture),
        u_size: size,
        u_density: density,
        u_stage: stage,
        u_screenTop: frame.screenTop,
        u_power: frame.power,
        u_dark: isDark ? 1 : 0,
        u_colorBackground: colors.background,
      });
      cover();
    },
  };
}
