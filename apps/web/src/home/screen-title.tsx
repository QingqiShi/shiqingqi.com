import * as stylex from "@stylexjs/stylex";
import { breakpoints } from "@tuja/ui/breakpoints.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { font, space } from "@tuja/ui/tokens.stylex";

/** The title of a screen, on the line of the page's controls. */
export function ScreenTitle({ children }: { children: string }) {
  return <h2 css={[typeRole.fluidH1, styles.title]}>{children}</h2>;
}

const styles = stylex.create({
  title: {
    position: "absolute",
    insetBlockStart: space._3,
    margin: 0,
    [font.vpHeading1]: {
      default: "1.5rem",
      [breakpoints.md]: "2rem",
      [breakpoints.lg]: "2.75rem",
    },
  },
});
