import type { DayPresence, Traveler } from "@/trips/types";

/** The travelers taking part on a given day, in the trip's order. */
export function presencesOnDay(
  travelers: Traveler[],
  dayId: string,
): DayPresence[] {
  return travelers.flatMap((traveler) => {
    if (!(dayId in traveler.days)) return [];
    const kind = traveler.days[dayId];
    return [
      {
        id: traveler.id,
        name: traveler.name,
        initial: traveler.initial,
        kind,
        via: traveler.via,
      },
    ];
  });
}
