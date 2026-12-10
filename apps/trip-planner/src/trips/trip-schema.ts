import { z } from "zod";
import { DAY_PARTS } from "./day-parts";
import { upgradeTripDocument } from "./legacy/upgrade-trip-document.ts";
import { PLACE_CATEGORIES } from "./place-categories.ts";

export const TRIP_SCHEMA_VERSION = 2;

/** The id of a thing in a trip, unique in the trip. */
export const entityId = z.string().regex(/^[a-z0-9-]{2,40}$/);
const id = entityId;
const text = z.string().trim().min(1);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const isoDate = z.iso.date();

/** A clock time, a part of the day, or `backup` for a plan B with no time. */
export const eventTimeSchema = z.union([
  clock,
  z.enum(DAY_PARTS),
  z.literal("backup"),
]);

export const travelMode = z.enum(["driving", "transit", "walking"]);

export const booking = z.object({
  date: text.optional(),
  time: text.optional(),
  party: text.optional(),
  by: text.optional(),
  contact: text.optional(),
  note: text.optional(),
});

export const restaurant = z.object({
  name: text,
  query: text,
  area: text.optional(),
  tag: text.optional(),
  description: text.optional(),
  price: text.optional(),
  website: z.url().optional(),
  menu: z.url().optional(),
  michelin: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  status: z.enum(["booked", "pick"]).optional(),
  booking: booking.optional(),
});

export const place = z.object({
  name: text,
  query: text,
  /** Sets the pin on a map. "other" when it is absent. */
  category: z.enum(PLACE_CATEGORIES).optional(),
  note: text.optional(),
  tier: z.enum(["primary", "backup", "optional"]).optional(),
  when: text.optional(),
});

export const tip = z.object({
  kind: z.enum([
    "parking",
    "fuel",
    "drive",
    "transit",
    "money",
    "warn",
    "info",
  ]),
  text,
});

export const navLeg = z.object({
  label: text,
  to: text,
  from: text.optional(),
  mode: travelMode.optional(),
  note: text.optional(),
  waypoints: z.array(text).optional(),
});

export const checklist = z.object({
  title: text,
  items: z.array(z.object({ id, text })).min(1),
  note: text.optional(),
});

export const roadSignGlyph = z.enum([
  "roadColors",
  "noEntry",
  "oneWay",
  "giveWay",
  "priority",
  "noParking",
  "ztl",
  "speedLimit",
  "speedCamera",
]);

export const roadSignGuide = z.object({
  title: text,
  signs: z
    .array(z.object({ glyph: roadSignGlyph, name: text, meaning: text }))
    .min(1),
  note: text.optional(),
});

/** A map that marks some of the trip's places, restaurants and lodgings, by their ids. */
export const placesMap = z.object({
  label: text,
  placeIds: z.array(id).min(1),
});

export const flightEndpoint = z.object({
  code: z.string().regex(/^[A-Z]{3}$/),
  city: text,
  time: clock.optional(),
  scheduledTime: clock.optional(),
  terminal: text.optional(),
  dayOffset: z.number().int().min(-1).max(2).optional(),
});

export const flight = z.object({
  number: text,
  airline: text.optional(),
  passenger: text.optional(),
  statusLabel: text.optional(),
  from: flightEndpoint,
  to: flightEndpoint,
  track: z.url().optional(),
  note: text.optional(),
});

/** Each kind of item that an event can hold, by its `type`. */
export const eventItemSchemas = {
  flight: flight.extend({ id, type: z.literal("flight") }),
  checklist: checklist.extend({ id, type: z.literal("checklist") }),
  roadSignGuide: roadSignGuide.extend({ id, type: z.literal("roadSignGuide") }),
  nav: navLeg.extend({ id, type: z.literal("nav") }),
  restaurant: restaurant.extend({ id, type: z.literal("restaurant") }),
  place: place.extend({ id, type: z.literal("place") }),
  placesMap: placesMap.extend({ id, type: z.literal("placesMap") }),
  tip: tip.extend({ id, type: z.literal("tip") }),
};

export const eventItemSchema = z.discriminatedUnion("type", [
  eventItemSchemas.flight,
  eventItemSchemas.checklist,
  eventItemSchemas.roadSignGuide,
  eventItemSchemas.nav,
  eventItemSchemas.restaurant,
  eventItemSchemas.place,
  eventItemSchemas.placesMap,
  eventItemSchemas.tip,
]);

export const highlight = z.object({
  label: text,
  kind: z.enum([
    "flight",
    "pickup",
    "dropoff",
    "checkin",
    "checkout",
    "reservation",
    "transit",
    "drive",
  ]),
  query: text.optional(),
  mode: travelMode.optional(),
});

export const tripEvent = z.object({
  id,
  time: eventTimeSchema,
  text: text.optional(),
  /** Marks the event as a fixed commitment in the day's at-a-glance card. */
  highlight: highlight.optional(),
  items: z.array(eventItemSchema),
});

export const lodging = z.object({
  id,
  name: text,
  query: text.optional(),
  address: text.optional(),
  phone: text.optional(),
  checkIn: text.optional(),
  checkOut: text.optional(),
  room: text.optional(),
  note: text.optional(),
  status: z.enum(["booked", "option", "pending"]).optional(),
  recommended: z.boolean().optional(),
});

export const night = z.object({
  summary: text.optional(),
  lodging: z.array(lodging),
  /** Says that this night has the same lodging as an earlier night. */
  sameLodgingAs: z.object({ dayId: id, label: text }).optional(),
  note: text.optional(),
  bookingUrl: z.url().optional(),
});

export const day = z.object({
  id,
  date: isoDate,
  title: text.optional(),
  routeSummary: text.optional(),
  driving: text.optional(),
  /** The driving time in minutes that `driving` describes, for sums and charts. */
  drivingMinutes: z.number().int().min(0).optional(),
  /** The written forecast, shown when no live forecast covers the day. */
  weather: z
    .object({ temp: text, summary: text, note: text.optional() })
    .optional(),
  /** The coordinates for fetching the day's live weather. */
  coords: z
    .object({
      lat: z.number().min(-90).max(90),
      lon: z.number().min(-180).max(180),
    })
    .optional(),
  events: z.array(tripEvent),
  /** Tips for the whole day. */
  tips: z.array(tip.extend({ id })),
  /** Restaurants with no time. */
  restaurants: z.array(restaurant.extend({ id })),
  /** Places with no time. */
  places: z.array(place.extend({ id })),
  night,
});

export const presence = z.enum(["arrive", "depart", "home", "present"]);

export const traveler = z.object({
  id,
  name: text,
  /** One or two characters for the avatar. */
  initial: z.string().trim().min(1).max(2),
  via: z.enum(["air", "ground"]),
  /** How the traveler takes part in each day, by day id. */
  days: z.record(id, presence),
});

export const tripSchema = z
  .object({
    schemaVersion: z.literal(TRIP_SCHEMA_VERSION),
    id,
    title: text,
    subtitle: text.optional(),
    /** A short line about who travels, such as "3 人自驾". */
    party: text.optional(),
    /** The language the trip's text is written in. */
    language: z.enum(["en", "zh"]),
    /** An IANA zone, such as Europe/London. It sets "today" and "now". */
    timeZone: z.string().refine(isTimeZone, "Unknown time zone"),
    /** The number of the first day. When it is absent, the days count from 0. */
    firstDayNumber: z.union([z.literal(0), z.literal(1)]).optional(),
    travelers: z.array(traveler),
    days: z.array(day).min(1),
  })
  .superRefine((trip, ctx) => {
    const seen = new Set<string>();
    const claim = (value: string, path: (string | number)[]) => {
      if (seen.has(value)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate id ${value}`,
          path,
        });
      }
      seen.add(value);
    };
    const dayIds = new Set(trip.days.map((d) => d.id));

    claim(trip.id, ["id"]);
    trip.travelers.forEach((p, pi) => {
      claim(p.id, ["travelers", pi, "id"]);
      for (const dayId of Object.keys(p.days)) {
        if (!dayIds.has(dayId)) {
          ctx.addIssue({
            code: "custom",
            message: `Unknown day ${dayId}`,
            path: ["travelers", pi, "days", dayId],
          });
        }
      }
    });

    trip.days.forEach((d, di) => {
      claim(d.id, ["days", di, "id"]);
      if (di > 0 && trip.days[di - 1].date >= d.date) {
        ctx.addIssue({
          code: "custom",
          message: "Days must be in date order, one per date",
          path: ["days", di, "date"],
        });
      }
      d.events.forEach((m, mi) => {
        claim(m.id, ["days", di, "events", mi, "id"]);
        m.items.forEach((item, ii) => {
          claim(item.id, ["days", di, "events", mi, "items", ii, "id"]);
          if (item.type === "checklist") {
            item.items.forEach((entry, ei) => {
              claim(entry.id, [
                "days",
                di,
                "events",
                mi,
                "items",
                ii,
                "items",
                ei,
                "id",
              ]);
            });
          }
        });
      });
      for (const [key, list] of [
        ["tips", d.tips],
        ["restaurants", d.restaurants],
        ["places", d.places],
        ["lodging", d.night.lodging],
      ] as const) {
        list.forEach((entry, i) => {
          claim(entry.id, ["days", di, key, i, "id"]);
        });
      }
      const sameLodgingAs = d.night.sameLodgingAs;
      if (
        sameLodgingAs &&
        !trip.days.slice(0, di).some((e) => e.id === sameLodgingAs.dayId)
      ) {
        ctx.addIssue({
          code: "custom",
          message: "A night can only repeat an earlier night",
          path: ["days", di, "night", "sameLodgingAs", "dayId"],
        });
      }
    });
  });

/** A trip as the database holds it: a document of an older schema version is upgraded first. */
export const storedTripSchema = z.preprocess(upgradeTripDocument, tripSchema);

export function isTimeZone(zone: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}
