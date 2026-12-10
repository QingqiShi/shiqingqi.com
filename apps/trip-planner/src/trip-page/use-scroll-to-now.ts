import { useEffect, useRef } from "react";
import type { Trip } from "#src/trips/types.ts";
import {
  buildDayTimeline,
  type DayEvent,
} from "./day-timeline/build-day-timeline.ts";
import { eventDomId } from "./day-timeline/event-dom-id.ts";
import { minutesInZone } from "./resolve-day.ts";
import { tripLocationHash } from "./use-trip-location.ts";

const MOBILE_QUERY = "(max-width: 47.99rem)";

/** Index of the event that's "now" — the last one already started. */
function currentEventIndex(events: DayEvent[], nowMinutes: number) {
  let index = 0;
  for (const [i, event] of events.entries()) {
    if (event.minutes <= nowMinutes) index = i;
  }
  return index;
}

/**
 * On a phone, scrolls once to the event of today that is now, when the page
 * opens at today.
 */
export function useScrollToNow(trip: Trip, todayIndex: number) {
  const doneRef = useRef(false);
  useEffect(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    const day = trip.days.at(todayIndex);
    if (todayIndex < 0 || !day) return;
    // The first render of the page does not know the hash yet. A page opened
    // at another day keeps its place.
    const { hash } = window.location;
    if (
      hash !== "" &&
      hash !== tripLocationHash({ view: "day", day: todayIndex })
    ) {
      return;
    }
    const events = buildDayTimeline(day);
    if (events.length === 0) return;
    if (!window.matchMedia(MOBILE_QUERY).matches) return;

    const nowMinutes = minutesInZone(new Date(), trip.timeZone);
    const index = currentEventIndex(events, nowMinutes);
    document
      .getElementById(eventDomId(events[index].id))
      ?.scrollIntoView({ block: "start" });
  }, [trip, todayIndex]);
}
