// TypeScript's DOM library declares the WebGPU flag types, but not the
// GPUBufferUsage, GPUMapMode and GPUShaderStage namespaces that hold the
// values. These values come from the WebGPU specification.

/** @internal */
export const GPU_BUFFER_USAGE = {
  MAP_READ: 0x0001,
  COPY_SRC: 0x0004,
  COPY_DST: 0x0008,
  INDEX: 0x0010,
  UNIFORM: 0x0040,
  STORAGE: 0x0080,
} as const;

/** @internal */
export const GPU_TEXTURE_USAGE = {
  COPY_DST: 0x02,
  TEXTURE_BINDING: 0x04,
  RENDER_ATTACHMENT: 0x10,
} as const;

/** @internal */
export const GPU_SHADER_STAGE = {
  VERTEX: 0x1,
  FRAGMENT: 0x2,
  COMPUTE: 0x4,
} as const;

/** @internal */
export const GPU_MAP_MODE = {
  READ: 0x1,
} as const;

/**
 * Blends a premultiplied colour over what the render target already holds,
 * the way the `<canvas>` elements composite over the page.
 *
 * @internal
 */
export const PREMULTIPLIED_BLEND: GPUBlendState = {
  color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
  alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
};

/**
 * The most device pixels per CSS px that the effect layer draws at.
 *
 * @internal
 */
export const MAX_PIXEL_RATIO = 2;
