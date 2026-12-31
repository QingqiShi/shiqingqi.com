const FULLSCREEN_VERTEX = `#version 300 es
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

const FRAGMENT_HEADER = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

export type UniformValue = number | readonly number[] | { texture: number };

interface GlProgram {
  use: (uniforms: Record<string, UniformValue>) => void;
}

/**
 * Compiles a program that covers its target with one triangle, unless
 * `vertexSource` gives its own geometry.
 */
export function createGlProgram(
  gl: WebGL2RenderingContext,
  fragmentSource: string,
  vertexSource = FULLSCREEN_VERTEX,
): GlProgram | undefined {
  const program = gl.createProgram();
  const sources = [
    [gl.VERTEX_SHADER, vertexSource],
    [gl.FRAGMENT_SHADER, FRAGMENT_HEADER + fragmentSource],
  ] as const;
  for (const [type, source] of sources) {
    const shader = gl.createShader(type);
    if (!shader) return;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error("Flow gradient:", gl.getShaderInfoLog(shader));
    }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error("Flow gradient:", gl.getProgramInfoLog(program));
    return;
  }

  const locations = new Map<string, WebGLUniformLocation | null>();
  return {
    use(uniforms) {
      gl.useProgram(program);
      for (const [name, value] of Object.entries(uniforms)) {
        let location = locations.get(name);
        if (location === undefined) {
          location = gl.getUniformLocation(program, name);
          locations.set(name, location);
        }
        if (typeof value === "number") gl.uniform1f(location, value);
        else if ("texture" in value) gl.uniform1i(location, value.texture);
        else if (value.length === 2) gl.uniform2f(location, value[0], value[1]);
        else gl.uniform3f(location, value[0], value[1], value[2]);
      }
    },
  };
}
