import { createGlProgram } from "../flow-gradient/create-gl-program";
import type { FlowRenderer } from "../flow-gradient/run-flow-gradient";
import hubGlowSource from "./hub-glow.glsl";

/** Returns `undefined` when the browser cannot compile the shader. */
export function createHubGlowRenderer(
  gl: WebGL2RenderingContext,
): FlowRenderer | undefined {
  const program = createGlProgram(gl, hubGlowSource);
  if (!program) return;
  return {
    render({ width, height, density, time, power, colors, isDark }) {
      gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
      program.use({
        u_size: [width, height],
        u_density: density,
        u_time: time,
        u_power: power,
        u_dark: isDark ? 1 : 0,
        u_colorBackground: colors.background,
      });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
