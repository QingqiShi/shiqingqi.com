import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { duration } from "@tuja/ui/primitives/motion.stylex";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { shadow, space } from "@tuja/ui/tokens.stylex";
import type { ReactNode, Ref } from "react";
import { cardTokens } from "./project-wheel.stylex.ts";

interface TurnButtonProps {
  ref: Ref<HTMLButtonElement>;
  /** The project, for a screen reader. */
  name: string;
  onClick: () => void;
  children: ReactNode;
}

/** The button in the top right corner of each side of the card, which turns it over. */
export function TurnButton({ ref, name, onClick, children }: TurnButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      data-card-control=""
      onClick={onClick}
      css={[
        buttonReset.base,
        typeRole.label,
        corner.squircle_round,
        styles.button,
      ]}
    >
      {children}
      <span css={a11y.srOnly}> {name}</span>
    </button>
  );
}

const styles = stylex.create({
  button: {
    position: "absolute",
    insetBlockStart: space._2,
    insetInlineEnd: space._2,
    blockSize: "2.25rem",
    paddingInline: space._3,
    color: color.foreground,
    backgroundColor: `color-mix(in oklab, ${color.foreground} 12%, ${color.card})`,
    boxShadow: shadow._2,
    opacity: cardTokens.controlsOpacity,
    pointerEvents: cardTokens.controlsPointer,
    transitionProperty: "opacity",
    transitionDuration: duration._300,
  },
});
