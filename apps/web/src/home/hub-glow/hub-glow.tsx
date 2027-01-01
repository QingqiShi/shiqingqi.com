"use client";

import { absoluteFill } from "@tuja/ui/primitives/layout.stylex";
import { LightCanvas } from "../flow-gradient/light-canvas.tsx";
import { createHubGlowRenderer } from "./create-hub-glow-renderer.ts";

/** The faint light behind the card in the middle of the wheel. */
export function HubGlow() {
  return (
    <div aria-hidden="true" css={absoluteFill.all}>
      <LightCanvas createRenderer={createHubGlowRenderer} />
    </div>
  );
}
