import type { z } from "zod";
import type { DAY_PARTS } from "./day-parts";
import type {
  booking,
  checklist,
  day,
  flight,
  flightEndpoint,
  highlight,
  lodging,
  tripEvent,
  eventItemSchema,
  eventTimeSchema,
  navLeg,
  traveler,
  place,
  placesMap,
  presence,
  restaurant,
  roadSignGlyph,
  roadSignGuide,
  night,
  tip,
  travelMode,
  tripSchema,
} from "./trip-schema";

export type Trip = z.infer<typeof tripSchema>;
export type Day = z.infer<typeof day>;
export type TripEvent = z.infer<typeof tripEvent>;
export type EventItem = z.infer<typeof eventItemSchema>;
export type EventTime = z.infer<typeof eventTimeSchema>;
export type DayPart = (typeof DAY_PARTS)[number];
export type Traveler = z.infer<typeof traveler>;
export type PresenceKind = z.infer<typeof presence>;
export type TravelVia = Traveler["via"];

export type Booking = z.infer<typeof booking>;
export type Restaurant = z.infer<typeof restaurant>;
export type MapPlace = z.infer<typeof place>;
export type PlacesMap = z.infer<typeof placesMap>;
export type PlaceTier = NonNullable<MapPlace["tier"]>;
export type Tip = z.infer<typeof tip>;
export type TipKind = Tip["kind"];
export type NavLeg = z.infer<typeof navLeg>;
export type TravelMode = z.infer<typeof travelMode>;
export type Checklist = z.infer<typeof checklist>;
export type RoadSignGuide = z.infer<typeof roadSignGuide>;
export type RoadSignGlyph = z.infer<typeof roadSignGlyph>;
export type Flight = z.infer<typeof flight>;
export type FlightEndpoint = z.infer<typeof flightEndpoint>;
export type Highlight = z.infer<typeof highlight>;
export type HighlightKind = Highlight["kind"];
export type Lodging = z.infer<typeof lodging>;
export type Night = z.infer<typeof night>;

/** One traveler's part in a single day, for the presence chips. */
export interface DayPresence {
  id: string;
  name: string;
  initial: string;
  kind: PresenceKind;
  via: TravelVia;
}

export type TripPhase = "before" | "during" | "after";

export interface ResolvedDay {
  index: number;
  phase: TripPhase;
  /** Whole days until the trip starts (only meaningful when phase is "before"). */
  daysUntil: number;
}
