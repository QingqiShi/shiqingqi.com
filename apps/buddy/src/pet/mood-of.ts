import type { LineKind } from "./types.ts";

export type Mood = "sleep" | "celebrating" | "worry" | "happy";

type MoodInput = {
  fiveHour: number | null;
  sevenDay: number | null;
  isOverForecast: boolean;
  isCelebrating: boolean;
};

export function moodOf(input: MoodInput): Mood {
  if (input.fiveHour !== null && input.fiveHour >= 100) return "sleep";
  if (input.isCelebrating) return "celebrating";
  const isTight =
    input.isOverForecast ||
    (input.fiveHour !== null && input.fiveHour >= 85) ||
    (input.sevenDay !== null && input.sevenDay >= 90);
  if (isTight) return "worry";

  return "happy";
}

export function lineKindsFor(
  mood: Mood,
  hour: number,
  streak: number,
  extra: { isLevelUp: boolean; broken: number | null },
): LineKind[] {
  if (mood === "celebrating" && extra.isLevelUp) return ["levelup"];
  if (mood !== "happy") return [mood];
  if (hour < 5) return ["night"];
  if (extra.broken !== null) return ["broken"];
  if (streak >= 7) return ["happy", "streak"];

  return ["happy"];
}
