import simplifyTrackers from "./simplify-trackers.json";

const ATOM = String.raw`(?:\[[^\]]*\]|\\.|(?<!\\)\.)`;
const LEADING_REPEAT = new RegExp(`^(${ATOM})[+*]`);
const OPEN_COUNT = /\{(\d+),\}/g;
const REPEAT = new RegExp(`(${ATOM})([+*])`, "g");
/** The longest run that a repeat in a pattern may match. A host name has at most 253 characters, so a tracker URL needs no longer run between two of its parts. */
const REPEAT_LIMIT = "253";

/**
 * Makes the matching of a pattern from the list take time linear in the
 * length of the URL. A pattern matches anywhere in the URL, so a repeat at its
 * start is not needed: it only requires one character (`+`) or none (`*`)
 * before the rest, and the function drops it. Other open repeats (`+`, `*` and
 * `{n,}`) get an upper limit. Without one, a crafted URL with many places
 * where the pattern can start makes the matching quadratic.
 */
export function limitPattern(pattern: string): string {
  const leading = LEADING_REPEAT.exec(pattern);
  const rest = leading
    ? `${leading[0].endsWith("+") ? leading[1] : ""}${pattern.slice(leading[0].length)}`
    : pattern;
  return rest
    .replace(
      REPEAT,
      (_, atom: string, repeat: string) =>
        `${atom}{${repeat === "+" ? "1" : "0"},${REPEAT_LIMIT}}`,
    )
    .replace(OPEN_COUNT, `{$1,${REPEAT_LIMIT}}`);
}

/** The open-tracking pixels of mail senders, from Simplify's list (see `simplify-trackers.json` for its source and licence). */
const TRACKER_PATTERN = new RegExp(
  Object.values(simplifyTrackers.patterns).flat().map(limitPattern).join("|"),
  "i",
);

/** True when the URL is a known open-tracking pixel. */
export function isTrackerUrl(url: string): boolean {
  return TRACKER_PATTERN.test(url);
}
