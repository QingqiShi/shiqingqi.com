"use client";

import * as stylex from "@stylexjs/stylex";
import { useRef } from "react";
import { homeLayout } from "../home-layout.stylex.ts";
import { createFlowGradientRenderer } from "./create-flow-gradient-renderer";
import { LightCanvas } from "./light-canvas";

export function FlowGradient() {
  const behindStatusBarRef = useRef<HTMLDivElement>(null);

  return (
    <>
      <div ref={behindStatusBarRef} css={styles.behindStatusBar} />
      <LightCanvas
        createRenderer={createFlowGradientRenderer}
        getScreenTop={() => behindStatusBarRef.current?.offsetHeight ?? 0}
      />
    </>
  );
}

const styles = stylex.create({
  behindStatusBar: {
    position: "absolute",
    blockSize: homeLayout.behindStatusBar,
  },
});
