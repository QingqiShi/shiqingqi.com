import { fillTemplate } from "./fill-template.ts";
import { DAY_MS, localTime } from "./local-time.ts";
import type { LensReading } from "./types.ts";
import type { PetCopy } from "./types.ts";

/** What a chart says about the day with this number. `said` puts the figure in words. */
export function readingOf(
  day: number,
  {
    figure,
    note,
    said,
  }: Pick<LensReading, "figure" | "note"> & { said: string },
  copy: PetCopy,
): LensReading {
  const { month, date: d, weekday } = localTime(day * DAY_MS, 0);
  const date = fillTemplate(copy.heatmap.date, {
    month: copy.months[month - 1] ?? "",
    d,
    weekday: copy.weekdays[weekday] ?? "",
  });

  return {
    date,
    figure,
    note,
    spoken: [date, said, note ?? ""]
      .filter((words) => words !== "")
      .join(" · "),
  };
}
