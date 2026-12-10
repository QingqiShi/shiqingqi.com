import { z } from "zod";
import { upgradeOp } from "../legacy/upgrade-op.ts";
import {
  entityId,
  highlight,
  lodging,
  eventItemSchemas,
  eventTimeSchema,
  presence,
} from "../trip-schema.ts";
import type { Lodging, EventItem } from "../types.ts";

/** An item of a trip: anything an event holds, or a lodging of a night. */
export type Item = EventItem | (Lodging & { type: "lodging" });
export type ItemKind = Item["type"];

/** An item that is one point on a map. */
export type PlacedItem = Extract<
  Item,
  { type: "place" | "restaurant" | "lodging" }
>;

export function isPlacedItem(item: Item): item is PlacedItem {
  return (
    item.type === "place" ||
    item.type === "restaurant" ||
    item.type === "lodging"
  );
}

/** The schema of each kind of item. It refuses a field that the kind does not have. */
export const itemSchemas = {
  flight: eventItemSchemas.flight.strict(),
  checklist: eventItemSchemas.checklist.strict(),
  roadSignGuide: eventItemSchemas.roadSignGuide.strict(),
  nav: eventItemSchemas.nav.strict(),
  restaurant: eventItemSchemas.restaurant.strict(),
  place: eventItemSchemas.place.strict(),
  placesMap: eventItemSchemas.placesMap.strict(),
  tip: eventItemSchemas.tip.strict(),
  lodging: lodging.extend({ type: z.literal("lodging") }).strict(),
};

/** The schema of any item. It refuses a field that the item's kind does not have. */
export const itemSchema = z.discriminatedUnion("type", [
  itemSchemas.flight,
  itemSchemas.checklist,
  itemSchemas.roadSignGuide,
  itemSchemas.nav,
  itemSchemas.restaurant,
  itemSchemas.place,
  itemSchemas.placesMap,
  itemSchemas.tip,
  itemSchemas.lodging,
]);

/** A day's list of items with no time, and the kind of item it holds. */
export const UNTIMED_LISTS = {
  restaurants: "restaurant",
  places: "place",
  tips: "tip",
  lodging: "lodging",
} as const satisfies Record<string, ItemKind>;
export type UntimedList = keyof typeof UNTIMED_LISTS;

type Patch<T> = { [K in keyof T]?: T[K] | null };
type ItemFields<T> = T extends Item ? Patch<Omit<T, "id" | "type">> : never;

/**
 * New values for the fields of an item. `null`, or text that is only space,
 * clears a field; a field that is not named stays. The kind of an item never
 * changes. For a restaurant or a place, `query` changes with `name` when the
 * two were equal.
 */
export type ItemPatch = ItemFields<Item>;

/** A new item. `query`, the text that finds it on a map, defaults to its name. */
export type NewItem =
  | Exclude<Item, { type: "restaurant" | "place" }>
  | (Omit<Extract<Item, { type: "restaurant" }>, "query"> & { query?: string })
  | (Omit<Extract<Item, { type: "place" }>, "query"> & { query?: string });

const nullable = <T extends z.ZodType>(schema: T) =>
  schema.nullable().optional();
const fields = z.record(z.string(), z.unknown());

/** Where an item is: in an event, or in one of a day's lists with no time (`lodging` is the lodging list of the day's night). */
const itemPlace = z.union([
  z.strictObject({ eventId: entityId }),
  z.strictObject({
    dayId: entityId,
    list: z.enum(["restaurants", "places", "tips", "lodging"]),
  }),
]);
export type ItemPlace = z.infer<typeof itemPlace>;

/**
 * The kinds of op. `expect` is the field that an op on an existing thing
 * carries. Pass `{}` for an op as the sender makes it, before `withExpect`.
 */
function opVariants<Expect extends z.core.$ZodLooseShape>(expect: Expect) {
  return [
    z.strictObject({
      op: z.literal("setTrip"),
      fields: z.strictObject({
        title: nullable(z.string()),
        subtitle: nullable(z.string()),
        party: nullable(z.string()),
        timeZone: nullable(z.string()),
        language: nullable(z.enum(["en", "zh"])),
      }),
      ...expect,
    }),
    z.strictObject({
      op: z.literal("setFirstDate"),
      date: z.iso.date(),
      ...expect,
    }),
    z.strictObject({
      op: z.literal("addDay"),
      id: entityId,
      before: entityId.optional(),
      /** The date of the new day. It defaults to the date of the position where the day goes. */
      date: z.iso.date().optional(),
    }),
    z.strictObject({ op: z.literal("removeDay"), id: entityId, ...expect }),
    z.strictObject({
      op: z.literal("moveDay"),
      id: entityId,
      before: entityId.optional(),
      ...expect,
    }),
    z.strictObject({
      op: z.literal("setDay"),
      id: entityId,
      fields: z.strictObject({
        title: nullable(z.string()),
        routeSummary: nullable(z.string()),
        driving: nullable(z.string()),
        drivingMinutes: nullable(z.number()),
        weather: nullable(
          z.object({
            temp: z.string(),
            summary: z.string(),
            note: z.string().optional(),
          }),
        ),
        coords: nullable(z.object({ lat: z.number(), lon: z.number() })),
      }),
      ...expect,
    }),
    z.strictObject({
      op: z.literal("addEvent"),
      dayId: entityId,
      before: entityId.optional(),
      event: z.strictObject({
        id: entityId,
        time: eventTimeSchema,
        text: z.string().optional(),
        highlight: highlight.optional(),
      }),
    }),
    z.strictObject({
      op: z.literal("setEvent"),
      id: entityId,
      fields: z.strictObject({
        time: eventTimeSchema.optional(),
        text: nullable(z.string()),
        highlight: nullable(highlight),
      }),
      ...expect,
    }),
    z.strictObject({
      op: z.literal("moveEvent"),
      id: entityId,
      dayId: entityId,
      before: entityId.optional(),
      ...expect,
    }),
    z.strictObject({ op: z.literal("removeEvent"), id: entityId, ...expect }),
    z.strictObject({
      op: z.literal("addItem"),
      to: itemPlace,
      before: entityId.optional(),
      item: z.custom<NewItem>(
        (value) =>
          typeof value === "object" &&
          value !== null &&
          "type" in value &&
          typeof value.type === "string" &&
          Object.hasOwn(itemSchemas, value.type),
      ),
    }),
    z.strictObject({
      op: z.literal("setItem"),
      id: entityId,
      fields: fields,
      ...expect,
    }),
    z.strictObject({
      op: z.literal("moveItem"),
      id: entityId,
      to: itemPlace,
      before: entityId.optional(),
      ...expect,
    }),
    z.strictObject({ op: z.literal("removeItem"), id: entityId, ...expect }),
    z.strictObject({
      op: z.literal("setNight"),
      dayId: entityId,
      fields: z.strictObject({
        summary: nullable(z.string()),
        note: nullable(z.string()),
        bookingUrl: nullable(z.string()),
        sameLodgingAs: nullable(
          z.object({ dayId: entityId, label: z.string() }),
        ),
      }),
      ...expect,
    }),
    z.strictObject({
      op: z.literal("setPresence"),
      travelerId: entityId,
      dayId: entityId,
      presence: presence.nullable(),
      ...expect,
    }),
  ] as const;
}

/**
 * One change to a trip. Each op on an existing thing carries `expect`: the
 * `digest` of that thing as the sender last saw it (see `expectedOf`).
 * `applyOps` checks the payload of an item against its kind.
 */
export const opSchema = z.preprocess(
  upgradeOp,
  z.discriminatedUnion("op", opVariants({ expect: z.string().min(1) })),
);

/** An op as the sender makes it, before `withExpect` adds `expect`. */
export const draftOpSchema = z.discriminatedUnion("op", opVariants({}));

export type Op = z.infer<typeof opSchema>;
export type DraftOp = z.infer<typeof draftOpSchema>;
