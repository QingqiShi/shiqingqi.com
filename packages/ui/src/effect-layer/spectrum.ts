/** The height of a line, in CSS px, by which the time of a change is set. */
const LINE = 26;

/**
 * How the words of a text turn into the next ones, in seconds: each word takes
 * `melt`, and the shortest wavelengths leave `fan` after the longest.
 *
 * @internal
 */
export const SPECTRUM = { melt: 0.95, fan: 0.26 } as const;

/**
 * The seconds that a change takes from the first word to the last, for
 * `height` CSS px of text on the screen.
 *
 * @internal
 */
export const spectrumSweep = (height: number) =>
  Math.min(0.855, 0.252 + (height / LINE) * 0.0495);

/**
 * The times of a change that takes `sweep`, in seconds from its start: `clear`,
 * when a last line with no words to turn into is gone, so that what is below
 * can move up, and `end`.
 *
 * @internal
 */
export const spectrumTimes = (sweep: number) => ({
  clear: sweep * 0.78 + 0.42,
  end: sweep + SPECTRUM.melt + SPECTRUM.fan,
});

/**
 * How far the threads can reach past the ends of a line, in CSS px.
 *
 * @internal
 */
export const SPECTRUM_PAD = 60;

/**
 * How far the threads rise and fall from their line, in CSS px.
 *
 * @internal
 */
export const SPECTRUM_LIFT = 7;
