import * as stylex from "@stylexjs/stylex";
import { agentLooks } from "./agent-looks.ts";
import { AgentSprite, BODY_BOX, type AgentPose } from "./agent-sprite.tsx";

const PM = { id: "pm", role: "pm", name: "pm", dismissed: false } as const;
const LOOK = agentLooks([PM]).get(PM.id);
/** The crown stands above the body, which is the box of the sprite. */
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

/** The portfolio manager as the room draws it, `width` rem wide. */
export function ManagerPortrait({
  width,
  pose = "idle",
}: {
  width: number;
  pose?: AgentPose;
}) {
  if (LOOK === undefined) return null;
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
      <AgentSprite look={LOOK} pose={pose} phase={0} hop={null} hopKey="" />
    </div>
  );
}
