import type { Styles } from "./px.ts";

/** Samples per second. */
const RATE = 120;
/** How far an interpolated number may differ from its sample, by unit. */
const TOLERANCE: Readonly<Record<string, number>> = {
  px: 0.25,
  "%": 0.02,
  deg: 0.1,
  "": 0.002,
};
const OTHER_TOLERANCE = 0.01;
/** The length, in px, that a factor of a custom property of unknown length is assumed to scale. */
const UNKNOWN_LENGTH = 16;
/**
 * A number in a CSS value, with its unit, or with the custom property that
 * it multiplies, as in `calc(0.5 * var(--space))`. Not a digit of a hex
 * colour or of a name such as `translate3d`.
 */
const NUMBER =
  /(?<![\w#.])-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?([a-z%]*)(?=\s*\*\s*var\((--[\w-]+)\)|)/gi;

/**
 * Returns the length, in px, of the custom property `name`, or null when it
 * is not a length.
 *
 * @internal
 */
type LengthOf = (name: string) => number | null;

const noLength: LengthOf = () => null;

interface Parsed {
  readonly shape: string;
  readonly numbers: readonly number[];
  readonly tolerances: readonly number[];
}

function parse(style: string, lengthOf: LengthOf): Parsed {
  const numbers: number[] = [];
  const tolerances: number[] = [];
  const shape = style.replace(
    NUMBER,
    (match, unit: string, factorOf: string | undefined) => {
      numbers.push(Number.parseFloat(match));
      tolerances.push(toleranceOf(unit.toLowerCase(), factorOf, lengthOf));
      return `\u0000${unit}`;
    },
  );
  return { shape, numbers, tolerances };
}

/** The tolerance of a number with `unit`, or of a factor of the custom property `factorOf`. */
function toleranceOf(
  unit: string,
  factorOf: string | undefined,
  lengthOf: LengthOf,
) {
  if (unit === "" && factorOf !== undefined) {
    const length = Math.abs(lengthOf(factorOf) ?? UNKNOWN_LENGTH);
    return length > 0 ? TOLERANCE.px / length : OTHER_TOLERANCE;
  }
  return TOLERANCE[unit] ?? OTHER_TOLERANCE;
}

/** Whether a straight line from `from` to `to` gives `sample` at the fraction `t` of the way. */
function reproduces(from: Parsed, to: Parsed, sample: Parsed, t: number) {
  if (from.shape !== sample.shape || to.shape !== sample.shape) return false;
  return sample.numbers.every((number, index) => {
    const mixed =
      from.numbers[index] + (to.numbers[index] - from.numbers[index]) * t;
    return Math.abs(mixed - number) <= sample.tolerances[index];
  });
}

interface Sample {
  readonly offset: number;
  readonly styles: Styles;
  readonly parsed: ReadonlyMap<string, Parsed>;
}

function sampleOf(offset: number, styles: Styles, lengthOf: LengthOf): Sample {
  const parsed = new Map<string, Parsed>();
  for (const [property, style] of Object.entries(styles)) {
    parsed.set(property, parse(style, lengthOf));
  }
  return { offset, styles, parsed };
}

function spans(samples: readonly Sample[], from: number, to: number) {
  const start = samples[from];
  const end = samples[to];
  if (end.parsed.size !== start.parsed.size) return false;
  for (let index = from + 1; index < to; index++) {
    const sample = samples[index];
    if (sample.parsed.size !== start.parsed.size) return false;
    const t = (sample.offset - start.offset) / (end.offset - start.offset);
    for (const [property, a] of start.parsed) {
      const b = end.parsed.get(property);
      const s = sample.parsed.get(property);
      if (b === undefined || s === undefined) return false;
      if (!reproduces(a, b, s, t)) return false;
    }
  }
  return true;
}

/**
 * Keyframes for the styles that `styleAt` gives over `length` seconds. It
 * samples at 120 Hz and keeps a sample only when a straight line between the
 * samples it keeps would miss it by more than a tolerance, such as 0.25px. A
 * value that cannot be interpolated, such as `visibility`, keeps the samples
 * on each side of its change. A factor of a custom property, as in
 * `calc(0.5 * var(--space))`, has the px tolerance divided by the length that
 * `lengthOf` gives the property.
 *
 * @internal
 */
export function sampleKeyframes(
  styleAt: (seconds: number) => Styles,
  length: number,
  lengthOf: LengthOf = noLength,
): { readonly offset: number; readonly styles: Styles }[] {
  const lengths = new Map<string, number | null>();
  const cachedLengthOf: LengthOf = (name) => {
    if (!lengths.has(name)) lengths.set(name, lengthOf(name));
    return lengths.get(name) ?? null;
  };
  const count = Math.max(1, Math.ceil(length * RATE));
  const samples = Array.from({ length: count + 1 }, (_, index) =>
    sampleOf(index / count, styleAt((index / count) * length), cachedLengthOf),
  );
  const kept = [samples[0]];
  let anchor = 0;
  for (let index = 2; index < samples.length; index++) {
    if (spans(samples, anchor, index)) continue;
    anchor = index - 1;
    kept.push(samples[anchor]);
  }
  kept.push(samples[count]);
  return kept;
}
