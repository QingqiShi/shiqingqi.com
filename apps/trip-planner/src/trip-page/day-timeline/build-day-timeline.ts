import { eventMinutes } from "./event-minutes.ts";
import type {
  Checklist,
  Day,
  Flight,
  MapPlace,
  TripEvent,
  EventItem,
  EventTime,
  NavLeg,
  PlacesMap,
  Restaurant,
  RoadSignGuide,
  Tip,
} from "@/trips/types";

type Item<T extends EventItem["type"]> = Extract<EventItem, { type: T }>;

/** An event of a day, with its items grouped by type. */
export interface DayEvent {
  id: string;
  time: EventTime;
  minutes: number;
  text?: string;
  flights: (Flight & { id: string })[];
  checklists: (Checklist & { id: string })[];
  roadSignGuides: (RoadSignGuide & { id: string })[];
  nav: (NavLeg & { id: string })[];
  restaurants: (Restaurant & { id: string })[];
  places: (MapPlace & { id: string })[];
  placesMaps: (PlacesMap & { id: string })[];
  tips: (Tip & { id: string })[];
}

function ofType<T extends EventItem["type"]>(event: TripEvent, type: T) {
  return event.items.filter((item): item is Item<T> => item.type === type);
}

/** The events of a day in time order. An event with no text and no items only marks a highlight, so it is left out. */
export function buildDayTimeline(day: Day): DayEvent[] {
  return day.events
    .filter((event) => event.text !== undefined || event.items.length > 0)
    .map((event) => ({
      id: event.id,
      time: event.time,
      minutes: eventMinutes(event.time),
      text: event.text,
      flights: ofType(event, "flight"),
      checklists: ofType(event, "checklist"),
      roadSignGuides: ofType(event, "roadSignGuide"),
      nav: ofType(event, "nav"),
      restaurants: ofType(event, "restaurant"),
      places: ofType(event, "place"),
      placesMaps: ofType(event, "placesMap"),
      tips: ofType(event, "tip"),
    }))
    .sort((a, b) => a.minutes - b.minutes);
}

/** Every nav leg of the day, in time order. */
export function dayNavLegs(day: Day): NavLeg[] {
  return buildDayTimeline(day).flatMap((event) => event.nav);
}
