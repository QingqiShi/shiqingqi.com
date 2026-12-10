import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { popoverSurface } from "@tuja/ui/components/popover-surface.stylex";
import { fill } from "@tuja/ui/primitives/layout.stylex";
import { rhythm, space } from "@tuja/ui/tokens.stylex";
import { WireframeBar } from "./wireframe-bar.tsx";

/**
 * The open state, the only state worth a tile. The real `Popover` opens on a
 * click and portals to a layer fixed to the viewport, so an inert plate cannot
 * host it. The trigger is the real `Button` and the panel wears the
 * component's own `popoverSurface` skin; only the placement is drawn.
 *
 * The panel holds lines of prose, not a stack of commands: a panel that holds
 * arbitrary content is what sets this tile apart from Menu button's, which
 * has the same shape otherwise.
 */
export function PopoverSpecimen() {
  return (
    <div css={[fill.inline, styles.stage]}>
      <Button size="sm">{t({ en: "Details", zh: "详情" })}</Button>
      <div css={[popoverSurface.base, styles.panel]}>
        <WireframeBar width="52%" strong />
        <WireframeBar width="84%" />
      </div>
    </div>
  );
}

const styles = stylex.create({
  stage: {
    position: "relative",
    display: "flex",
    justifyContent: "center",
    alignItems: "flex-start",
    // Reserves the panel's height, since the panel itself is out of flow, and
    // leaves the gap between the two that the component's `offset` would.
    minBlockSize: "4.75rem",
  },
  panel: {
    position: "absolute",
    insetBlockEnd: 0,
    // Held off the inline edges so the panel's own corners stay clear of the
    // tile's corner clip.
    insetInlineStart: space._1,
    insetInlineEnd: space._1,
    display: "flex",
    flexDirection: "column",
    gap: rhythm.tight,
    paddingBlock: space._1,
    paddingInline: space._2,
  },
});
