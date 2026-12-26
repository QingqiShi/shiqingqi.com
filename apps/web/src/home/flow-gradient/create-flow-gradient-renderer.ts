import { createMesh } from "./create-mesh";

/** Foreground hues for the gradient, as normalised RGB triples. */
export interface ColorOptions {
  colorTop?: [number, number, number];
  colorBottom?: [number, number, number];
  colorAltTop?: [number, number, number];
  colorAltBottom?: [number, number, number];
  /**
   * Base colour the gradient blends into at the bottom, as normalised RGB.
   * Sourced at runtime from the `color.background` token (see flow-gradient.tsx)
   * so it matches the page background — never hardcode a value here.
   */
  colorBackground?: [number, number, number];
}

interface Context {
  gl: WebGL2RenderingContext;
  program: WebGLProgram;
  canvas: HTMLCanvasElement;
}

function createProgram(
  gl: WebGL2RenderingContext,
  vertexShaderSrc: string,
  fragmentShaderSrc: string,
): WebGLProgram | undefined {
  const program = gl.createProgram();
  const sources = [
    [gl.VERTEX_SHADER, vertexShaderSrc],
    [gl.FRAGMENT_SHADER, fragmentShaderSrc],
  ] as const;
  for (const [type, source] of sources) {
    const shader = gl.createShader(type);
    if (!shader) return;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error("Flow gradient:", gl.getProgramInfoLog(program));
    return;
  }
  return program;
}

function createPipeline(
  canvas: HTMLCanvasElement,
  vertexShaderSrc: string,
  fragmentShaderSrc: string,
): Context | undefined {
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: false });
  if (!gl) return;
  const program = createProgram(gl, vertexShaderSrc, fragmentShaderSrc);
  if (!program) return;

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  const position = gl.getAttribLocation(program, "a_position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  return { gl, program, canvas };
}

/** Fills the bound buffer with the mesh, and returns its number of vertices. */
function uploadMesh(gl: WebGL2RenderingContext) {
  const mesh = createMesh(gl.canvas.width, gl.canvas.height, 10);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh), gl.STATIC_DRAW);
  return mesh.length / 2;
}

/** Sets each uniform, a number or a vector of two or three, by its name. */
function createUniformSetter(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
) {
  const locations = new Map<string, WebGLUniformLocation | null>();
  return (uniforms: Record<string, number | number[]>) => {
    for (const [name, value] of Object.entries(uniforms)) {
      let location = locations.get(name);
      if (location === undefined) {
        location = gl.getUniformLocation(program, name);
        locations.set(name, location);
      }
      if (typeof value === "number") gl.uniform1f(location, value);
      else if (value.length === 2) gl.uniform2fv(location, value);
      else gl.uniform3fv(location, value);
    }
  };
}

function resizeCanvasToDisplaySize(canvas: HTMLCanvasElement) {
  const width = Math.floor(canvas.clientWidth * window.devicePixelRatio);
  const height = Math.floor(canvas.clientHeight * window.devicePixelRatio);
  if (canvas.width === width && canvas.height === height) return false;
  canvas.width = width;
  canvas.height = height;
  return true;
}

function computeDPI(width: number): number {
  const dpr = window.devicePixelRatio;
  const breakpoints = [768, 1080, 2000].map((bp) => bp * dpr);

  // For each breakpoint we compute a different DPI factor to make the flowing
  // gradient look good.
  const offsets = [
    // md offset
    width / breakpoints[0] - 1,
    // lg offset
    breakpoints[1] / breakpoints[0] - 1 + (width / breakpoints[1] - 1),
    // xl offset
    breakpoints[1] / breakpoints[0] -
      1 +
      (breakpoints[2] / breakpoints[1] - 1) +
      (width / breakpoints[2] - 1),
  ];

  // Return the correct computed DPI factor based on the width
  if (width < breakpoints[0]) return dpr;
  if (width < breakpoints[1]) return dpr + offsets[0];
  if (width < breakpoints[2]) return dpr + offsets[1];
  return dpr + offsets[2];
}

interface PointerState {
  mousePosition: [number, number];
  rippleStrength: number;
  rippleStrengthTarget: number;
  ripplePhase: number;
}

function setupPointerEvents(signal: AbortSignal): PointerState {
  const pointerState: PointerState = {
    mousePosition: [0, 0],
    rippleStrength: 1,
    rippleStrengthTarget: 1,
    ripplePhase: 0,
  };

  document.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      pointerState.mousePosition = [
        e.clientX * window.devicePixelRatio,
        e.clientY * window.devicePixelRatio +
          document.documentElement.scrollTop * window.devicePixelRatio,
      ];
    },
    { signal, passive: true },
  );

  document.addEventListener(
    "pointerdown",
    (e) => {
      if (
        e.pointerType === "touch" ||
        (e.pointerType === "mouse" && e.button !== 0)
      ) {
        return;
      }
      pointerState.rippleStrengthTarget = 1.5;
    },
    { signal },
  );

  document.addEventListener(
    "pointerup",
    (e) => {
      if (
        e.pointerType === "touch" ||
        (e.pointerType === "mouse" && e.button !== 0)
      ) {
        return;
      }
      pointerState.rippleStrengthTarget = 1;
    },
    { signal },
  );

  return pointerState;
}

function createAnimationLoop({
  render,
  fps = 30,
  signal,
}: {
  render: (time: number) => void;
  fps?: number;
  signal?: AbortSignal;
}) {
  let animationId: number | null = null;
  let lastFrameTime = performance.now();
  const frameDuration = 1000 / fps;
  const startTime = performance.now();

  const handleFrame: FrameRequestCallback = (timestamp) => {
    if (signal?.aborted) return;

    const elapsed = timestamp - lastFrameTime;
    if (elapsed >= frameDuration) {
      lastFrameTime = timestamp - (elapsed % frameDuration);
      render(timestamp - startTime);
    }

    animationId = requestAnimationFrame(handleFrame);
  };

  animationId = requestAnimationFrame(handleFrame);

  return () => {
    if (animationId !== null) cancelAnimationFrame(animationId);
  };
}

function startLoop(
  { gl, program, canvas }: Context,
  colorsRef: { current: ColorOptions },
  { reducedMotion = false } = {},
) {
  const abortController = new AbortController();
  const setUniforms = createUniformSetter(gl, program);

  const startTime = performance.now();

  // Resize canvas
  let resized = false;
  const observer = new ResizeObserver(() => {
    resized = resizeCanvasToDisplaySize(canvas);
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    render(performance.now() - startTime);
  });
  observer.observe(canvas);

  // Ripple effect mouse tracking
  const pointerState = reducedMotion
    ? ({
        mousePosition: [0, 0],
        rippleStrength: 1,
        rippleStrengthTarget: 1,
        ripplePhase: 0,
      } satisfies PointerState)
    : setupPointerEvents(abortController.signal);

  let vertexCount: number | undefined;
  let lastTimestamp = 0;
  const render = (timestamp: number) => {
    const deltaTime = (timestamp - lastTimestamp) / 1000;
    lastTimestamp = timestamp;

    if (resized || vertexCount === undefined) {
      vertexCount = uploadMesh(gl);
      resized = false;
    }

    if (!reducedMotion) {
      const rippleSpeed = 5; // 1 / 0.2s = 5
      pointerState.rippleStrength +=
        (pointerState.rippleStrengthTarget - pointerState.rippleStrength) *
        rippleSpeed *
        deltaTime;
      pointerState.rippleStrength =
        Math.floor(pointerState.rippleStrength * 1000) / 1000;

      pointerState.ripplePhase +=
        rippleSpeed * deltaTime * pointerState.rippleStrength * 1.5;
      pointerState.ripplePhase =
        Math.floor(pointerState.ripplePhase * 1000) / 1000;
    }

    const {
      colorTop = [0, 0, 0.2],
      colorBottom = [0, 0, 0.8],
      colorAltTop = [1, 0, 0],
      colorAltBottom = [1, 0, 0],
      colorBackground,
    } = colorsRef.current;

    setUniforms({
      u_resolution: [gl.canvas.width, gl.canvas.height],
      u_dpi: computeDPI(gl.canvas.width),
      u_time: reducedMotion ? 0 : timestamp,
      u_colorTop: colorTop,
      u_colorBottom: colorBottom,
      u_colorAltTop: colorAltTop,
      u_colorAltBottom: colorAltBottom,
      // Set by flow-gradient.tsx from the `color.background` token before the first
      // frame; omitted only if that read failed, leaving the GL default.
      ...(colorBackground ? { u_colorBackground: colorBackground } : null),
      u_mouse: pointerState.mousePosition,
      u_rippleStrength: pointerState.rippleStrength,
      u_ripplePhase: pointerState.ripplePhase,
    });

    gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
  };

  let cancelAnimation: (() => void) | undefined;
  if (!reducedMotion) {
    cancelAnimation = createAnimationLoop({
      render,
      signal: abortController.signal,
      fps: 60,
    });
  }

  return () => {
    cancelAnimation?.();
    observer.disconnect();
    abortController.abort();
  };
}

/**
 * Build the WebGL pipeline for `canvas`. The returned handle exposes the
 * canvas plus `start`, which begins the render loop and returns its cleanup.
 * It returns `undefined` when the browser gives no WebGL context.
 */
export function createFlowGradientRenderer(
  canvas: HTMLCanvasElement,
  vertexShaderSrc: string,
  fragmentShaderSrc: string,
) {
  const context = createPipeline(canvas, vertexShaderSrc, fragmentShaderSrc);
  if (!context) return;
  return {
    canvas: context.canvas,
    start: (
      colorsRef: { current: ColorOptions },
      options?: { reducedMotion?: boolean },
    ) => startLoop(context, colorsRef, options),
  };
}
