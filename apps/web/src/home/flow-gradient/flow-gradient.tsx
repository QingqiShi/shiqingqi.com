"use client";

import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { useResolvedTheme } from "@tuja/ui/hooks/use-resolved-theme";
import { useReducedMotion } from "@tuja/ui/motion/use-reduced-motion";
import { layer } from "@tuja/ui/tokens.stylex";
import { useEffect, useRef } from "react";
import { homeLayout } from "../home-layout.stylex.ts";
import { createFlowGradientRenderer } from "./create-flow-gradient-renderer";
import { runFlowGradient, type FlowColors } from "./run-flow-gradient";

// The page background is not here. It comes from the canvas's own
// `background-color`, so that it always matches the token of the page.
const DARK_HUES = {
  top: [0, 0, 0.2],
  bottom: [0, 0, 0.8],
  altTop: [1, 0, 0],
  altBottom: [1, 0, 0],
} satisfies Omit<FlowColors, "background">;

const LIGHT_HUES = {
  top: [0.6, 0.5, 0.7],
  bottom: [0.4, 0.4, 1],
  altTop: [1, 0.3, 0.3],
  altBottom: [1, 0.3, 0.3],
} satisfies Omit<FlowColors, "background">;

function readBackground(canvas: HTMLCanvasElement): FlowColors["background"] {
  const channels = getComputedStyle(canvas).backgroundColor.match(/[\d.]+/g);
  const [red = 0, green = 0, blue = 0] = channels?.map(Number) ?? [];
  return [red / 255, green / 255, blue / 255];
}

/** Without a GPU, one frame can block the page for half a second. */
function isSoftwareRendered(gl: WebGL2RenderingContext) {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(
    gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
  );
  return /swiftshader|llvmpipe|softpipe|basic render|software/i.test(name);
}

/**
 * The width of the bar that Safari keeps beside the page on a closed iPhone
 * Duo. Safari paints the page behind it, but no CSS unit gives its width.
 */
function getSideBarWidth() {
  if (!navigator.userAgent.includes("iPhone")) return 0;
  return Math.max(0, outerWidth - document.documentElement.clientWidth);
}

export function FlowGradient() {
  const isDark = useResolvedTheme() === "dark";
  const reducedMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const behindStatusBarRef = useRef<HTMLDivElement>(null);
  const flowRef = useRef<ReturnType<typeof runFlowGradient>>(undefined);
  const paletteRef = useRef<{ colors: FlowColors; isDark: boolean }>(undefined);

  // The <html> class is already right here: `themeHack` set it before
  // hydration, and ThemeApplier's layout effect sets it on later changes.
  useEffect(() => {
    if (!canvasRef.current) return;
    const hues = isDark ? DARK_HUES : LIGHT_HUES;
    const background = readBackground(canvasRef.current);
    paletteRef.current = { colors: { ...hues, background }, isDark };
    flowRef.current?.redraw();
  }, [isDark]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const root = document.documentElement;
    const abort = new AbortController();
    let isOnScreen = true;
    const reachDisplayEdge = () => {
      // A page wider than the viewport snaps back to its first screen when a
      // finger moves sideways on another one, so the light is wide only in sight.
      const barWidth = isOnScreen ? getSideBarWidth() : 0;
      canvas.style.width = `calc(100% + ${String(barWidth)}px)`;
      // A finger can drag the page sideways to the part behind the bar, even
      // where `overflow-x` clips it. A visitor who zooms in needs to do that.
      const isZoomed = (visualViewport?.scale ?? 1) > 1;
      root.style.touchAction =
        barWidth > 0 && !isZoomed ? "pan-y pinch-zoom" : "";
    };
    reachDisplayEdge();
    const options = { signal: abort.signal };
    addEventListener("resize", reachDisplayEdge, options);
    visualViewport?.addEventListener("resize", reachDisplayEdge, options);
    const observer = new IntersectionObserver((entries) => {
      isOnScreen = entries.at(-1)?.isIntersecting ?? true;
      reachDisplayEdge();
    });
    observer.observe(canvas);
    return () => {
      abort.abort();
      observer.disconnect();
      root.style.touchAction = "";
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas?.getContext("webgl2", { alpha: false, antialias: false });
    const renderer = gl && createFlowGradientRenderer(gl);
    if (!canvas) return;
    if (!renderer) {
      // An opaque canvas that nothing draws on is black, also on a light page.
      canvas.style.visibility = "hidden";
      return;
    }
    const flow = runFlowGradient(canvas, renderer, {
      getColors: () =>
        paletteRef.current ?? {
          colors: { ...DARK_HUES, background: [0, 0, 0] },
          isDark: true,
        },
      getScreenTop: () => behindStatusBarRef.current?.offsetHeight ?? 0,
      isStill: reducedMotion || isSoftwareRendered(gl),
    });
    flowRef.current = flow;
    return () => {
      flow.stop();
      flowRef.current = undefined;
    };
  }, [reducedMotion]);

  return (
    <>
      <div ref={behindStatusBarRef} css={styles.behindStatusBar} />
      <canvas ref={canvasRef} css={styles.canvas} />
    </>
  );
}

const styles = stylex.create({
  behindStatusBar: {
    position: "absolute",
    blockSize: homeLayout.behindStatusBar,
  },
  canvas: {
    width: "100%",
    height: "100%",
    backgroundColor: color.background,
    zIndex: layer.base,
  },
});
