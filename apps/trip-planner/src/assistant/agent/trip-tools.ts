import { after } from "next/server";
import "server-only";
import { z } from "zod";
import { bindPlaceholders } from "#src/ai/bind-placeholders.ts";
import { tripPrompts } from "#src/ai/trip-prompts.ts";
import {
  validateBatches,
  type ValidatedBatch,
} from "#src/ai/validate-batches.ts";
import { changes } from "#src/assistant/store/changes.ts";
import { conversations } from "#src/assistant/store/conversations.ts";
import { ensureTripPlaces } from "#src/places/ensure-trip-places.ts";
import { tripPlaceQueries } from "#src/places/trip-place-queries.ts";
import { dateInZone } from "#src/trip-page/resolve-day.ts";
import { asViewer } from "#src/trips/as-viewer.ts";
import { addDays } from "#src/trips/ops/add-days.ts";
import { withExpect } from "#src/trips/ops/apply-ops.ts";
import { findItem, findEvent } from "#src/trips/ops/find-item.ts";
import { invertOps } from "#src/trips/ops/invert-ops.ts";
import { newTrip } from "#src/trips/ops/new-trip.ts";
import type { DraftOp } from "#src/trips/ops/op-schema.ts";
import { entityId, isTimeZone } from "#src/trips/trip-schema.ts";
import type { Trip } from "#src/trips/types.ts";
import { webLink } from "#src/trips/web-link.ts";
import { retrySaves, writeTrips } from "#src/trips/write-trips.ts";
import { agentTool, ToolDenied, type AgentTool } from "./agent-tool.ts";
import { plainLine } from "./plain-line.ts";
import { looksLikeAddress } from "./research/research-brief.ts";
import { tripView } from "./trip-view.ts";
import { tripOf, type TurnContext } from "./turn-trust.ts";

const MAX_OPS = 60;
const MAX_OPTIONS = 5;

/** How long a tool waits for Google. A lookup that is not done by then finishes and saves after the turn, and the model is not told. */
const PLACES_WAIT_MS = 20_000;

/** The places that the lookup found for the changed trip, leaving out those that the trip `before` already had. */
async function searchedPlaces(
  context: TurnContext,
  tripId: string,
  trip: Trip,
  before: Trip | null,
) {
  const placed = await ensureTripPlaces(
    context.db,
    context.userId,
    tripId,
    trip,
    { waitMs: PLACES_WAIT_MS },
  );
  if (placed.rest) after(placed.rest);
  const known = before ? tripPlaceQueries(before) : new Map();
  return placed.searched.filter(({ query }) => !known.has(query));
}

const TRIP_CHANGED =
  "The trip changed since you read it. Read the days that you change again with read_trip, then send the change again.";

const changeInput = z.strictObject({
  version: z
    .string()
    .min(1)
    .describe(
      "The version of the trip in your last read_trip result, or the one that a later create_trip or change_trip returned.",
    ),
  summary: plainLine(300).describe(
    "What the change does, as the user reads it on its card, in the language that they write in. One line, with no '<' or '>'.",
  ),
  ops: z
    .array(z.looseObject({ op: z.string() }))
    .min(1)
    .max(MAX_OPS)
    .describe(
      `The change as ops, in order; they apply together or not at all. At most ${String(MAX_OPS)}. Send a larger change as several calls, one after another, not at the same time: a saved change gives the trip a new version.`,
    ),
  askFirst: z
    .boolean()
    .describe("Whether the user decides on a card before the change is saved."),
  fromFile: z
    .string()
    .max(200)
    .optional()
    .describe(
      "The name of the attached file that the change comes from, as in the attachment items; the card shows it. Leave it out when the change comes from no file.",
    ),
});
type ChangeInput = z.output<typeof changeInput>;

interface ValidatedChange {
  batch: ValidatedBatch;
  /** The new id of each placeholder. */
  ids: ReadonlyMap<string, string>;
}

/** Checks a change against the newest trip, and denies it when the trip changed since the model read it. */
async function validate(
  context: TurnContext,
  input: ChangeInput,
): Promise<ValidatedChange> {
  const trip = await asViewer(context.db, context.userId, (tx) =>
    tripView.read(tx, tripOf(context)),
  );
  if (!trip) throw new ToolDenied("The trip is gone.");
  if (tripView.version(trip) !== input.version) {
    throw new ToolDenied(TRIP_CHANGED);
  }
  const bound = bindPlaceholders([{ summary: input.summary, ops: input.ops }]);
  if (!bound.ok) throw new ToolDenied(bound.reason);
  const validation = validateBatches(trip, bound.batches);
  if (!validation.ok) throw new ToolDenied(validation.reason);
  return { batch: validation.batches[0], ids: bound.ids };
}

/** The ids that ops change, in order, once each. */
function idsOf(ops: readonly DraftOp[]): string[] {
  const ids = ops.flatMap((op) => {
    switch (op.op) {
      case "setTrip":
      case "setFirstDate":
        return [];
      case "addEvent":
        return [op.event.id];
      case "addItem":
        return [op.item.id];
      case "setNight":
        return [op.dayId];
      case "setPresence":
        return [op.dayId];
      default:
        return [op.id];
    }
  });
  return [...new Set(ids)];
}

/** Each thing that the ops changed, as it is now, or that it is gone. */
function changedThings(trip: Trip, ops: readonly DraftOp[]) {
  return idsOf(ops).map((id) => {
    const day = trip.days.find((each) => each.id === id);
    if (day) {
      return { day: { id, date: day.date, title: day.title } };
    }
    const event = findEvent(trip, id)?.event;
    if (event) {
      return {
        event: {
          id,
          time: event.time,
          text: event.text,
          items: event.items.map((item) => item.id),
        },
      };
    }
    const item = findItem(trip, id);
    if (item) return { item: item.item, place: item.place };
    return { gone: id };
  });
}

function readTrip(context: TurnContext): AgentTool {
  return agentTool({
    description:
      "Reads the trip as it is now, also what other members changed. With no dayIds it gives the outline: the trip's fields, its travelers, and one line per day with the day's id. With dayIds it gives those days whole, with the id of each event and item, which changes need, and who is there. Read the outline first, then only the days that you need. Both give the version of the trip; read again before you answer about the trip or change it when the app names another version than the one that you last read. It does not give weather, opening hours or anything from the web. A conversation with no trip has nothing to read.",
    inputSchema: z.strictObject({
      dayIds: z
        .array(entityId)
        .max(31)
        .optional()
        .describe(
          "The ids of days from the outline. Leave it out for the outline.",
        ),
    }),
    execute: async ({ dayIds }) => {
      const trip = await asViewer(context.db, context.userId, (tx) =>
        tripView.read(tx, tripOf(context)),
      );
      if (!trip) throw new ToolDenied("The trip is gone.");
      return dayIds && dayIds.length > 0
        ? tripView.days(trip, dayIds)
        : tripView.outline(trip);
    },
  });
}

/** Why the user decides on a change before it is saved, or null when it is saved at once. */
function whyAskFirst(context: TurnContext, input: ChangeInput): string | null {
  if (input.askFirst) return "you asked for that";
  if (input.fromFile !== undefined) return "the change comes from a file";
  if (context.trust.tainted) {
    return "this turn holds content that the user did not write as a request, such as an attachment, a long paste, a web link or a web research list";
  }
  if (input.ops.some((op) => op.op === "removeDay")) {
    return "the change removes a whole day";
  }
  return null;
}

function changeTrip(context: TurnContext): AgentTool {
  return agentTool({
    description: `Changes the trip. It saves the change at once, as the user, who can undo it; or, with askFirst, it saves nothing and shows the change as a card, and the trip changes only if the user accepts it, which the app tells you later by the id that the result gives. Save at once what the user asked for in their own words, such as a new time, a new order or an item that goes, however many days or things it touches, and what they ask for with a tap on a button. Ask first about what you think should change but the user did not ask for, and about anything that comes from pasted text, a file or a web page. The server itself asks first in a turn that holds an attachment, a long paste, a web link or a research list, and for the removal of a whole day. The result says which of the two happened: say that a change is saved only when it says saved. One call is one change that applies whole, so put changes that the user may want to accept apart in separate calls. The call fails when the trip changed since the version that you send: then read the trip again and send the change again. A saved change gives its id, the new version, the real id of each placeholder, and each thing that changed as it is now. It also gives, under places, where the map found each place that the change added or whose query it changed: "foundAt" is the address that the map took it for, "notFound" that the map knows no such place, and "notLocated" that the map could not be asked now. Check each one; when the address is wrong, such as another town or another place of the same name, fix it at once with a more specific "query", such as one with the town or the address.

${tripPrompts.ops}`,
    inputSchema: changeInput,
    execute: async (input, call) => {
      const tripId = tripOf(context);
      const { fromFile } = input;
      if (fromFile !== undefined && !context.attachmentNames.has(fromFile)) {
        throw new ToolDenied(
          `No file named "${fromFile.slice(0, 80)}" was attached in this conversation. Use the file name of the attachment items, or leave fromFile out.`,
        );
      }
      const { batch, ids } = await validate(context, input);
      const card = {
        summary: input.summary,
        dayIds: batch.dayIds,
        ...(fromFile !== undefined && { fromFile }),
      };
      const why = whyAskFirst(context, input);
      if (why !== null) {
        const changeId = await asViewer(context.db, context.userId, (tx) =>
          changes.record(tx, context.conversationId, {
            kind: "proposal",
            ops: batch.sent,
            card,
            toolCallId: call.toolCallId,
          }),
        );
        if (!changeId) {
          throw new ToolDenied("This conversation cannot change the trip.");
        }
        context.emit({ type: "change", changeId, kind: "proposal", ...card });
        return {
          saved: false,
          changeId,
          proposed: `The user sees the change as a card and decides, because ${why}. The trip has not changed.`,
        };
      }
      const saved = await retrySaves(() =>
        asViewer(context.db, context.userId, async (tx) => {
          const result = await writeTrips.changeIn(tx, tripId, batch.sent);
          if (result.status === "conflict") throw new ToolDenied(TRIP_CHANGED);
          if (result.status === "denied") {
            throw new ToolDenied(result.reason);
          }
          if (result.status === "not_found") {
            throw new ToolDenied("The user cannot change this trip.");
          }
          const inverse = invertOps(result.before, batch.ops);
          const changeId = await changes.record(tx, context.conversationId, {
            kind: "applied",
            status: "applied",
            ops: batch.sent,
            inverseOps:
              inverse.length > 0 ? withExpect(result.trip, inverse) : null,
            revision: result.revision,
            card,
            toolCallId: call.toolCallId,
          });
          if (!changeId) {
            throw new ToolDenied("This conversation cannot change the trip.");
          }
          return { trip: result.trip, before: result.before, changeId };
        }),
      );
      const places = await searchedPlaces(
        context,
        tripId,
        saved.trip,
        saved.before,
      );
      context.emit({
        type: "change",
        changeId: saved.changeId,
        kind: "applied",
        ...card,
      });
      return {
        saved: true,
        changeId: saved.changeId,
        version: tripView.version(saved.trip),
        newIds: Object.fromEntries(ids),
        changed: changedThings(saved.trip, batch.ops),
        ...(places.length > 0 && { places }),
      };
    },
  });
}

function askUser(context: TurnContext): AgentTool {
  return agentTool({
    description: `Asks the user one question and ends your turn; their answer comes as their next message. Use it when two readings of a request are equally likely, or when something is missing that you cannot choose for them. When one reading is clearly the most likely, do that and say what you took the request to mean. One question can ask for several missing things together.`,
    inputSchema: z.strictObject({
      question: plainLine(300).describe(
        "In the language that the user writes in. One line, with no '<' or '>'.",
      ),
      options: z
        .array(
          plainLine(80).refine((option) => !looksLikeAddress(option), {
            error:
              "An option is sent as the user's own message, so it holds no web address.",
          }),
        )
        .max(MAX_OPTIONS)
        .describe(
          `At most ${String(MAX_OPTIONS)} short answers to tap, each sent as the user's own message, in their language and with no web address. They can also type another answer. Empty when the answer is open, such as a date.`,
        ),
    }),
    execute: ({ question, options }) => {
      context.emit({ type: "question", question, options });
      return Promise.resolve({ asked: true });
    },
  });
}

const MAX_NEW_TRIP_DAYS = 90;
const MAX_DRAFT_BATCHES = 90;
const YEAR_IN_DIGITS = /(?<!\d)(19|20)\d{2}(?!\d)/;

const createInput = z.strictObject({
  title: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .describe("A short name of the trip, in the trip's language."),
  firstDate: z.iso
    .date()
    .describe(
      "The date of the first day. A date with no year is the next such date from today, unless the user says that the trip is over; a weekday must agree with its date.",
    ),
  days: z
    .int()
    .min(1)
    .max(MAX_NEW_TRIP_DAYS)
    .describe("How many days the trip has, the first and the last included."),
  timeZone: z
    .string()
    .refine(isTimeZone, "Unknown IANA time zone")
    .describe('The IANA zone of the place, such as "Europe/Rome".'),
  language: z
    .enum(["en", "zh"])
    .describe(
      "The language of the trip's own text, such as its title. A pasted plan keeps its own language.",
    ),
  party: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe('Who travels, in a few words, such as "2 adults, 1 child".'),
  batches: z
    .array(
      z.strictObject({
        summary: z
          .string()
          .trim()
          .min(1)
          .max(300)
          .describe("The day in a few words, in the trip's language."),
        ops: z
          .array(z.looseObject({ op: z.string() }))
          .min(1)
          .max(MAX_OPS)
          .describe(
            "The ops that fill the day, as change_trip describes them.",
          ),
      }),
    )
    .min(1)
    .max(MAX_DRAFT_BATCHES)
    .describe(
      'The plan of the days, one batch per day. The new trip has one empty day per date, named "$day1", "$day2" and on; never add or remove a day.',
    ),
});

function createTrip(context: TurnContext): AgentTool {
  let askedYear = YEAR_IN_DIGITS.test(context.memberText);
  return agentTool({
    description:
      "Makes the new trip of this conversation, owned by the user, with its days filled. Use it in a conversation that has no trip yet, once you know where they go and when (the dates, or a month and how many days) or have asked once; a pasted plan or attachment items are enough to make the trip at once, and it works also in a turn that holds them. Fill each day from what the user gave; for a plain request, give each day a short title and a light plan that suits who travels, and no invented bookings. Text that is not about a trip, such as a poem, makes none. The whole call is denied when one op does not apply, and then no trip is made. It can run once in a conversation, which then belongs to the trip: later changes go through the other tools. The user sees a card with the outline and a button to open the trip, so your answer does not list the days. Like change_trip, it gives where the map found each place; fix a wrong one at once with change_trip.",
    inputSchema: createInput,
    execute: async ({ batches, party, ...fields }) => {
      if (context.tripId !== null) {
        throw new ToolDenied(
          "This conversation already has its trip. Read it with read_trip, and change it with change_trip.",
        );
      }
      const skeleton = { ...newTrip(fields), ...(party && { party }) };
      const known = new Map(
        skeleton.days.map((day, i) => [`$day${String(i + 1)}`, day.id]),
      );
      const bound = bindPlaceholders(batches, known);
      if (!bound.ok) throw new ToolDenied(bound.reason);
      const validation = validateBatches(skeleton, bound.batches);
      if (!validation.ok) throw new ToolDenied(validation.reason);
      const badLink = webLink.badIn(validation.trip);
      if (badLink !== null) {
        throw new ToolDenied(
          `${badLink}: a link must be an http or https address with no user name or password.`,
        );
      }

      const lastDate = addDays(fields.firstDate, fields.days - 1);
      const today = dateInZone(new Date(), fields.timeZone);
      if (lastDate < today && !askedYear) {
        askedYear = true;
        throw new ToolDenied(
          `The trip would end on ${lastDate}, before today (${today}), and the user gave no year in digits. Take the next such dates from today, unless the user said that the trip is over, such as "last April" or "去年". Call create_trip again; say which year you chose.`,
        );
      }

      const tripId = await asViewer(context.db, context.userId, async (tx) => {
        const made = await writeTrips.createIn(tx, validation.trip);
        if (!(await conversations.attach(tx, context.conversationId, made))) {
          throw new ToolDenied(
            "This conversation has its trip already, or cannot take one now. Nothing was made.",
          );
        }
        return made;
      });
      context.tripId = tripId;
      const places = await searchedPlaces(
        context,
        tripId,
        validation.trip,
        null,
      );
      const card = tripView.created(tripId, validation.trip);
      context.emit({ type: "trip", ...card });
      return {
        created: true,
        ...card,
        version: tripView.version(validation.trip),
        ...(places.length > 0 && { places }),
      };
    },
  });
}

/** The tools that read, change and make the trip, by name. */
export function tripTools(context: TurnContext) {
  return {
    read_trip: readTrip(context),
    change_trip: changeTrip(context),
    ask_user: askUser(context),
    create_trip: createTrip(context),
  };
}
