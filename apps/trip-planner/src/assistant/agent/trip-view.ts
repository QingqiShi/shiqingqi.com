import { desc, eq } from "drizzle-orm";
import { tripRevisions } from "#src/db/schema.ts";
import type { Transaction } from "#src/trips/as-viewer.ts";
import { dayNumber } from "#src/trips/day-number.ts";
import { digest } from "#src/trips/ops/digest.ts";
import { dayLists } from "#src/trips/ops/find-item.ts";
import { storedTripSchema } from "#src/trips/trip-schema.ts";
import type { Day, TripEvent, Trip } from "#src/trips/types.ts";

/**
 * The version of a trip: a digest that changes with each change to the
 * trip. It is not the revision number: a save by the same author soon after
 * the last one goes into the same revision (`trips_save`).
 */
function version(trip: Trip): string {
  return digest(trip);
}

/** The newest trip, for a member of it, or null. */
async function read(tx: Transaction, tripId: string): Promise<Trip | null> {
  const rows = await tx
    .select({ document: tripRevisions.document })
    .from(tripRevisions)
    .where(eq(tripRevisions.tripId, tripId))
    .orderBy(desc(tripRevisions.revision))
    .limit(1);
  const newest = rows.at(0);
  return newest ? storedTripSchema.parse(newest.document) : null;
}

const MAX_LINE_CHARS = 400;

function cut(text: string, limit: number): string {
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function eventLine(event: TripEvent): string {
  const names = event.items.map((item) => {
    switch (item.type) {
      case "flight":
        return `flight ${item.number}`;
      case "checklist":
      case "roadSignGuide":
        return item.title;
      case "nav":
        return item.label;
      case "placesMap":
        return `map: ${item.label}`;
      case "tip":
        return item.text;
      default:
        return item.name;
    }
  });
  const text = event.text ? [event.text] : [];
  return `${event.time} ${[...text, ...names].join(", ")}`;
}

/** One line for a day: its number, id, date, title and what it holds. */
function outlineLine(trip: Trip, day: Day, index: number): string {
  const events = day.events.map(eventLine);
  const lists = dayLists(day)
    .filter(({ items }) => items.length > 0)
    .map(({ list, items }) => `${list}: ${String(items.length)}`);
  const parts = [
    `Day ${String(dayNumber(trip, index))}`,
    `id "${day.id}"`,
    day.date,
    ...(day.title ? [day.title] : []),
    ...(events.length > 0 ? [events.join("; ")] : []),
    ...(lists.length > 0 ? [`lists: ${lists.join(", ")}`] : []),
  ];
  return cut(parts.join(" · "), MAX_LINE_CHARS);
}

/** What `read_trip` gives with no days: the trip in short, one line per day. */
function outline(trip: Trip) {
  return {
    version: version(trip),
    title: trip.title,
    subtitle: trip.subtitle,
    party: trip.party,
    timeZone: trip.timeZone,
    language: trip.language,
    travelers: trip.travelers.map((traveler) => ({
      id: traveler.id,
      name: traveler.name,
    })),
    days: trip.days.map((day, index) => outlineLine(trip, day, index)),
  };
}

/** What `read_trip` gives for some days: each whole, with the ids that ops name, and who is there. */
function days(trip: Trip, dayIds: readonly string[]) {
  const wanted = new Set(dayIds);
  return {
    version: version(trip),
    days: trip.days.flatMap((day, index) =>
      wanted.has(day.id)
        ? [
            {
              day: dayNumber(trip, index),
              ...day,
              travelers: trip.travelers.map((traveler) => ({
                id: traveler.id,
                name: traveler.name,
                presence: traveler.days[day.id] ?? null,
              })),
            },
          ]
        : [],
    ),
    unknownDayIds: dayIds.filter(
      (id) => !trip.days.some((day) => day.id === id),
    ),
  };
}

/** A trip that the assistant made, as its card shows it. */
export interface CreatedTrip {
  tripId: string;
  title: string;
  firstDate: string;
  lastDate: string;
  /** One line per day: its title, or what it holds. */
  days: { date: string; line: string }[];
}

const MAX_CARD_LINE_CHARS = 120;

function created(tripId: string, trip: Trip): CreatedTrip {
  return {
    tripId,
    title: trip.title,
    firstDate: trip.days[0].date,
    lastDate: trip.days[trip.days.length - 1].date,
    days: trip.days.map((day) => ({
      date: day.date,
      line: cut(
        day.title ??
          day.events
            .map((event) => eventLine(event).replace(/^\S+ /, ""))
            .join(" · "),
        MAX_CARD_LINE_CHARS,
      ),
    })),
  };
}

/** The trip as the assistant reads it, as the user. */
export const tripView = { version, read, outline, days, created };
