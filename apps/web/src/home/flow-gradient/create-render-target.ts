interface RenderTarget {
  texture: WebGLTexture;
  width: number;
  height: number;
  /** Does nothing when the size is the same. */
  resize: (width: number, height: number) => void;
  /** Sends the next draws into the texture. */
  begin: () => void;
  /** Puts what was drawn in the texture, for a target with `samples`. */
  end: () => void;
}

/**
 * A texture to draw into. `maxSamples` smooths the edges of what is drawn, as
 * far as the GPU can: for float formats it may have no samples at all.
 */
export function createRenderTarget(
  gl: WebGL2RenderingContext,
  format: "half-float" | "bytes",
  maxSamples = 0,
): RenderTarget {
  const internalFormat = format === "half-float" ? gl.RGBA16F : gl.RGBA8;
  const type = format === "half-float" ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  const supported: unknown = gl.getInternalformatParameter(
    gl.RENDERBUFFER,
    internalFormat,
    gl.SAMPLES,
  );
  const samples =
    supported instanceof Int32Array
      ? Math.min(maxSamples, Math.max(0, ...supported))
      : 0;
  const texture = gl.createTexture();
  const framebuffer = gl.createFramebuffer();
  const drawBuffer = samples ? gl.createFramebuffer() : framebuffer;
  const smooth = samples ? gl.createRenderbuffer() : null;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const target: RenderTarget = {
    texture,
    width: 0,
    height: 0,
    resize(width, height) {
      const nextWidth = Math.max(1, Math.round(width));
      const nextHeight = Math.max(1, Math.round(height));
      if (nextWidth === target.width && nextHeight === target.height) return;
      target.width = nextWidth;
      target.height = nextHeight;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        internalFormat,
        target.width,
        target.height,
        0,
        gl.RGBA,
        type,
        null,
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        texture,
        0,
      );
      if (!samples) return;
      gl.bindRenderbuffer(gl.RENDERBUFFER, smooth);
      gl.renderbufferStorageMultisample(
        gl.RENDERBUFFER,
        samples,
        internalFormat,
        target.width,
        target.height,
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, drawBuffer);
      gl.framebufferRenderbuffer(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.RENDERBUFFER,
        smooth,
      );
    },
    begin() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, drawBuffer);
      gl.viewport(0, 0, target.width, target.height);
    },
    end() {
      if (!samples) return;
      const { width, height } = target;
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, drawBuffer);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, framebuffer);
      gl.blitFramebuffer(
        0,
        0,
        width,
        height,
        0,
        0,
        width,
        height,
        gl.COLOR_BUFFER_BIT,
        gl.NEAREST,
      );
    },
  };
  return target;
}
