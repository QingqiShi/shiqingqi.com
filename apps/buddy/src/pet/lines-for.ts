import type { LineKind, PetCopy } from "./types.ts";

export type LineContext = {
  streak: number;
  broken: number | null;
  level: string;
  total: string | null;
  today: string | null;
  hit: string | null;
  tokens: string | null;
  fiveHour: string | null;
  sevenDay: string | null;
  usedUpAt: string | null;
  reset: string | null;
  pr: string | null;
  time: string;
  /** How long ago the owner's Mac last uploaded. */
  ago: string | null;
  /** The waterings and pats on the owner's Macs and on the web page together. */
  watered: number;
  patted: number;
};

const PLACEHOLDER = /\{(\w+)\}/g;

/** The line with its placeholders filled, or null when the context lacks one of them. */
function fillLine(line: string, context: LineContext): string | null {
  const values: Record<string, string | number | null> = context;
  const isMissing = Array.from(line.matchAll(PLACEHOLDER)).some(
    ([, name]) => !(name in values) || values[name] === null,
  );
  if (isMissing) return null;

  return line.replace(PLACEHOLDER, (_, name: string) => String(values[name]));
}

export function linesFor(
  lineKinds: readonly LineKind[],
  context: LineContext,
  copy: PetCopy,
) {
  const out: { kind: LineKind; text: string }[] = [];
  for (const kind of lineKinds) {
    for (const line of copy.lines[kind]) {
      const text = fillLine(line, context);
      if (text !== null) out.push({ kind, text });
    }
  }

  return out;
}
