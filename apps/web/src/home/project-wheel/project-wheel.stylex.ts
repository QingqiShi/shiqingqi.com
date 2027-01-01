import * as stylex from "@stylexjs/stylex";
import { homeTokens } from "../home-layout.stylex.ts";

const BESIDE =
  "@media (max-height: 480px) and (min-width: 560px) and (orientation: landscape)";

export const wheelLayout = stylex.defineConsts({
  /** A phone on its side: the words stand beside the wheel, not in it. */
  BESIDE,
});

/** From the hub to the middle of an icon on a phone on its side. */
const LOW_RADIUS = `(${homeTokens.screen} - 64px) / 2`;

export const wheelTokens = stylex.defineVars({
  /**
   * From the hub to the middle of an icon.
   *
   * The edge of the screen must not cut an icon in half. A wide screen shows
   * the whole wheel. An upright phone shows the icon at the top and its two
   * neighbours, sin 40° of the radius from the middle, and nothing of the icons
   * at sin 120°.
   */
  radius: {
    default: `min(clamp(230px, ${homeTokens.screen} * 0.41, 420px), (50vw - 32px) / 0.985)`,
    "@media (max-width: 599px) and (orientation: portrait)": `clamp((50vw + 20px) / 0.866, ${homeTokens.screen} * 0.41, (50vw - 24px) / 0.643)`,
    [BESIDE]: `calc(${LOW_RADIUS})`,
  },
});

export const cardTokens = stylex.defineVars({
  /** The width of the card: what the words under it leave of the wheel. */
  width: {
    default: `min(${wheelTokens.radius} * 0.9, ${wheelTokens.radius} * 1.5 - 134px)`,
    [BESIDE]: wheelTokens.radius,
  },
  /** Whether the controls over the recording show, and take the pointer. */
  controlsOpacity: "1",
  controlsPointer: "auto",
});
