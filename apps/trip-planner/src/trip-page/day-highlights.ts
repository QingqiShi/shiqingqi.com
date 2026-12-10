import { eventMinutes } from "./day-timeline/event-minutes.ts";
import type { Day, Highlight, EventTime } from "@/trips/types";

export interface DayHighlight extends Highlight {
  eventId: string;
  time: EventTime;
  /** The event also shows in the timeline, so the row can jump to it. */
  inTimeline: boolean;
}

/** The day's fixed commitments, in time order, for the at-a-glance list. */
export function dayHighlights(day: Day): DayHighlight[] {
  return day.events
    .flatMap((event) =>
      event.highlight
        ? [
            {
              ...event.highlight,
              eventId: event.id,
              time: event.time,
              minutes: eventMinutes(event.time),
              inTimeline: event.text !== undefined || event.items.length > 0,
            },
          ]
        : [],
    )
    .sort((a, b) => a.minutes - b.minutes)
    .map(({ minutes: _minutes, ...highlight }) => highlight);
}
