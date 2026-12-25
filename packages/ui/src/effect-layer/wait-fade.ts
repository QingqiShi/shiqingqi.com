import { cssSeconds } from "../motion/css-tween.ts";
import { waitingText } from "./waiting-text.stylex.ts";

/**
 * How long the look of a waiting text takes to come and to go, in seconds.
 *
 * @internal
 */
export const WAIT_FADE = cssSeconds(waitingText.fade);
