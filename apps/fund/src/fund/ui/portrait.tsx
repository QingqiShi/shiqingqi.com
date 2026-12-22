import * as stylex from "@stylexjs/stylex";
import { BEAR_LOOK, MANAGER_LOOK } from "./agent-looks.ts";
import { AgentSprite, BODY_BOX, type AgentPose } from "./agent-sprite.tsx";

const LOOKS = { manager: MANAGER_LOOK, bear: BEAR_LOOK };
/** The hat stands above the body, which is the box of the sprite. */
const HAT_ROWS = 3;

const styles = stylex.create({
  portrait: {
    position: "relative",
    flexShrink: 0,
    display: "block",
  },
  size: (inlineSize: string, blockSize: string, paddingTop: string) => ({
    inlineSize,
    blockSize,
    marginBlockStart: paddingTop,
  }),
});

/** The portfolio manager, or the one that argues against it, drawn as the room draws its agents, `width` rem wide. */
export function Portrait({
  of = "manager",
  width,
  pose = "idle",
}: {
  of?: keyof typeof LOOKS;
  width: number;
  pose?: AgentPose;
}) {
  const cell = width / BODY_BOX.width;
  return (
    <div
      aria-hidden
      css={[
        styles.portrait,
        styles.size(
          `${String(width)}rem`,
          `${String(cell * BODY_BOX.height)}rem`,
          `${String(cell * HAT_ROWS)}rem`,
        ),
      ]}
    >
      <AgentSprite
        look={LOOKS[of]}
        pose={pose}
        phase={0}
        hop={null}
        hopKey=""
      />
    </div>
  );
}
