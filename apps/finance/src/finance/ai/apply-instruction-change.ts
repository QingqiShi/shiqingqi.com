import type { InstructionChange } from "./types.ts";

/** The index of the line of `instructions` that equals `target` after both are trimmed, or -1. */
export function findInstructionLine(
  instructions: string,
  target: string | null,
) {
  const wanted = target?.trim();
  if (!wanted) return -1;
  return instructions.split("\n").findIndex((line) => line.trim() === wanted);
}

/**
 * The instructions after `change`: the line that it replaces is overwritten,
 * or the new line is added at the end when the instructions have no such line.
 */
export function applyInstructionChange(
  instructions: string,
  change: InstructionChange,
) {
  const line = change.line.trim();
  const index = findInstructionLine(instructions, change.replaces);
  if (index !== -1) {
    const lines = instructions.split("\n");
    lines[index] = line;
    return lines.join("\n").trim();
  }
  const kept = instructions.trimEnd();
  return kept === "" ? line : `${kept}\n${line}`;
}
