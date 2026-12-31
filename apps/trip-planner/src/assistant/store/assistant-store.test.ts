import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { users } from "#src/db/auth-schema.ts";
import {
  assistantChanges,
  assistantConversations,
  assistantMemories,
  assistantFiles,
  assistantMessages,
  tripMembers,
} from "#src/db/schema.ts";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { tripSharing } from "#src/share/trip-sharing.ts";
import { asViewer, type Transaction } from "#src/trips/as-viewer.ts";
import { writeTrips } from "#src/trips/write-trips.ts";
import { changes } from "./changes.ts";
import { conversations } from "./conversations.ts";
import { files } from "./files.ts";
import { memories } from "./memories.ts";
import { messages } from "./messages.ts";

let db: TestDb;

beforeAll(async () => {
  db = await createTestDb();
});

afterAll(() => db.close());

async function addUser() {
  const [{ id }] = await db
    .insert(users)
    .values({
      id: crypto.randomUUID(),
      email: `${crypto.randomUUID()}@example.com`,
    })
    .returning({ id: users.id });
  return id;
}

const NEW_TRIP = {
  title: "Three days in Rome",
  firstDate: "2027-03-01",
  days: 3,
  timeZone: "Europe/Rome",
  language: "en",
} as const;

function as<T>(userId: string, run: (tx: Transaction) => Promise<T>) {
  return asViewer(db, userId, run);
}

async function tripWithEditor() {
  const owner = await addUser();
  const editor = await addUser();
  const tripId = await writeTrips.create(db, owner, NEW_TRIP);
  await db
    .insert(tripMembers)
    .values({ tripId, userId: editor, role: "editor" });
  return { owner, editor, tripId };
}

/** A conversation of the user in the trip, with a message, a card and a personal memory. */
async function talk(userId: string, tripId: string | null) {
  return as(userId, async (tx) => {
    const conversation =
      tripId === null
        ? await conversations.start(tx, null)
        : await conversations.current(tx, tripId);
    if (!conversation) throw new Error("No conversation.");
    await messages.append(tx, conversation.id, null, [
      {
        kind: "model",
        message: { role: "user", content: "No early flights." },
      },
    ]);
    const changeId = await changes.record(
      tx,
      conversation.id,
      tripId === null
        ? { kind: "research", card: { title: "A card" } }
        : { kind: "proposal", ops: [], card: { title: "A card" } },
    );
    if (!changeId) throw new Error("No change.");
    expect(
      await memories.write(
        tx,
        "personal",
        "preferences.md",
        "No early flights.",
      ),
    ).toBe("written");
    return { conversationId: conversation.id, changeId };
  });
}

it("shows a conversation, its messages, its changes and a personal memory only to their user", async () => {
  const { owner, editor, tripId } = await tripWithEditor();
  const { conversationId, changeId } = await talk(owner, tripId);

  for (const viewer of [editor, await addUser()]) {
    await as(viewer, async (tx) => {
      expect(await conversations.get(tx, conversationId)).toBeNull();
      expect(await conversations.list(tx, tripId)).toEqual([]);
      expect(await messages.read(tx, conversationId)).toEqual([]);
      expect(await changes.list(tx, conversationId)).toEqual([]);
      expect(await changes.get(tx, changeId)).toBeNull();
      expect(await memories.list(tx, "personal")).toEqual([]);
      for (const table of [
        assistantConversations,
        assistantMessages,
        assistantChanges,
        assistantMemories,
      ]) {
        expect(await tx.$count(table)).toBe(0);
      }
      expect(await changes.decide(tx, changeId, "accept")).toBeNull();
      expect(
        await messages.append(tx, conversationId, null, [
          { kind: "model", message: { role: "user", content: "Hi" } },
        ]),
      ).toBeNull();
    });
  }

  for (const statement of [
    sql`insert into assistant_conversations (user_id) values (${owner})`,
    sql`update assistant_conversations set summary = 'x'`,
    sql`delete from assistant_messages`,
    sql`update assistant_changes set status = 'accepted'`,
    sql`insert into assistant_memories (user_id, path, content) values (${owner}, 'a.md', 'x')`,
  ]) {
    await expect(as(owner, (tx) => tx.execute(statement))).rejects.toThrow();
  }

  await as(owner, async (tx) => {
    expect(await messages.read(tx, conversationId)).toHaveLength(1);
    expect(await changes.get(tx, changeId)).toMatchObject({
      status: "pending",
    });
    expect(await memories.read(tx, "personal", "preferences.md")).toMatchObject(
      { content: "No early flights." },
    );
  });
});

it("keeps a conversation's files for its user alone, adds one only for the turn that holds the conversation", async () => {
  const { owner, editor, tripId } = await tripWithEditor();
  const file = { mediaType: "text/plain", data: new TextEncoder().encode("A") };
  const { conversationId, id } = await as(owner, async (tx) => {
    const conversation = await conversations.current(tx, tripId);
    if (!conversation) throw new Error("No conversation.");
    expect(
      await files.add(tx, conversation.id, crypto.randomUUID(), file),
    ).toBeNull();
    const turn = await conversations.takeTurn(tx, conversation.id, 60);
    if (!turn) throw new Error("No turn.");
    const added = await files.add(tx, conversation.id, turn, file);
    if (!added) throw new Error("No file.");
    return { conversationId: conversation.id, id: added };
  });

  expect(await as(owner, (tx) => files.read(tx, conversationId, [id]))).toEqual(
    new Map([[id, file]]),
  );
  await as(editor, async (tx) => {
    expect(await files.read(tx, conversationId, [id])).toEqual(new Map());
    expect(await tx.$count(assistantFiles)).toBe(0);
  });
  await expect(
    as(owner, (tx) => tx.execute(sql`delete from assistant_files`)),
  ).rejects.toThrow();
});

it("shows a trip's memory to its members only, and lets only them write it", async () => {
  const { owner, editor, tripId } = await tripWithEditor();
  const stranger = await addUser();
  const scope = { tripId };

  expect(
    await as(owner, (tx) => memories.write(tx, scope, "plan.md", "No car.")),
  ).toBe("written");
  expect(
    await as(stranger, (tx) =>
      memories.write(tx, scope, "plan.md", "Rent a car."),
    ),
  ).toBe("forbidden");

  expect(await as(stranger, (tx) => memories.list(tx, scope))).toEqual([]);
  expect(
    await as(editor, (tx) => memories.read(tx, scope, "plan.md")),
  ).toMatchObject({ content: "No car." });
});

/** What the user can read of a trip's assistant, and whether a write goes through. */
function assistantOf(userId: string, tripId: string) {
  return as(userId, async (tx) => ({
    conversations: await tx.$count(
      assistantConversations,
      eq(assistantConversations.tripId, tripId),
    ),
    messages: await tx.$count(assistantMessages),
    changes: await tx.$count(assistantChanges),
    tripMemory: (await memories.list(tx, { tripId })).length,
    canWrite:
      (await memories.write(tx, { tripId }, "check.md", "x")) === "written" &&
      (await memories.remove(tx, { tripId }, "check.md")) === 1,
  }));
}
const OPEN = {
  conversations: 1,
  messages: 1,
  changes: 1,
  tripMemory: 1,
  canWrite: true,
};
const CLOSED = {
  conversations: 0,
  messages: 0,
  changes: 0,
  tripMemory: 0,
  canWrite: false,
};

it("closes a trip's assistant while the trip is deleted, and gives all of it back after", async () => {
  const { owner, editor, tripId } = await tripWithEditor();
  const { conversationId } = await talk(editor, tripId);
  await as(owner, (tx) => memories.write(tx, { tripId }, "plan.md", "No car."));

  await writeTrips.remove(db, owner, tripId);
  expect(await assistantOf(editor, tripId)).toEqual(CLOSED);
  await as(editor, async (tx) => {
    expect(await conversations.end(tx, conversationId)).toBe(false);
    expect(await conversations.takeTurn(tx, conversationId, 60)).toBeNull();
    // A personal memory is not the trip's.
    expect(await memories.list(tx, "personal")).toHaveLength(1);
  });

  await writeTrips.undelete(db, owner, tripId);
  expect(await assistantOf(editor, tripId)).toEqual(OPEN);
});

it("hides a trip's assistant from a member who is removed, and gives it back when the member joins again", async () => {
  const { owner, editor, tripId } = await tripWithEditor();
  await talk(editor, tripId);
  await as(editor, (tx) =>
    memories.write(tx, { tripId }, "plan.md", "No car."),
  );

  expect(await tripSharing.removeMember(db, owner, tripId, editor)).toBe(true);
  expect(await assistantOf(editor, tripId)).toEqual(CLOSED);

  const made = await tripSharing.createInvite(db, owner, tripId, new Date());
  if (typeof made === "string") throw new Error(`No invite: ${made}.`);
  expect(await tripSharing.acceptInvite(db, editor, made.token)).toBe(tripId);
  expect(await assistantOf(editor, tripId)).toEqual(OPEN);
  expect(await tripSharing.isInviteOpen(db, made.token)).toBe(false);
});

it("restores a deleted memory file for someone who can change it, unless another file has its path", async () => {
  const { owner, editor, tripId } = await tripWithEditor();
  const scope = { tripId };
  const id = await as(owner, async (tx) => {
    await memories.write(tx, scope, "plan.md", "No car.");
    await memories.write(tx, "personal", "seats.md", "Aisle.");
    await memories.remove(tx, scope, "plan.md");
    await memories.remove(tx, "personal", "seats.md");
    expect(await memories.read(tx, scope, "plan.md")).toBeNull();
    await memories.write(tx, scope, "plan.md", "Rent a car.");
    const [deleted] = await memories.listDeleted(tx, scope);
    return deleted.id;
  });
  const [personal] = await as(owner, (tx) =>
    memories.listDeleted(tx, "personal"),
  );

  await as(await addUser(), async (tx) => {
    expect(await memories.listDeleted(tx, scope)).toEqual([]);
    expect(await memories.restore(tx, id)).toBe("missing");
  });
  await as(editor, async (tx) => {
    expect(await memories.listDeleted(tx, "personal")).toEqual([]);
    expect(await memories.restore(tx, personal.id)).toBe("missing");
    expect(await memories.restore(tx, id)).toBe("exists");
    await memories.remove(tx, scope, "plan.md");
    expect(await memories.restore(tx, id)).toBe("restored");
    expect(await memories.read(tx, scope, "plan.md")).toMatchObject({
      content: "No car.",
    });
    expect(await memories.listDeleted(tx, scope)).toMatchObject([
      { content: "Rent a car." },
    ]);
  });
});

it("reads a message back exactly as it was written", async () => {
  const owner = await addUser();
  const message = {
    role: "assistant",
    content: [
      {
        type: "tool-call",
        input: { zebra: 1, b: "nul \u0000 here", aa: "lone \ud800 half" },
      },
    ],
  };
  const read = await as(owner, async (tx) => {
    const conversation = await conversations.start(tx, null);
    if (!conversation) throw new Error("No conversation.");
    await messages.append(tx, conversation.id, null, [
      { kind: "model", message },
    ]);
    return messages.read(tx, conversation.id);
  });
  expect(JSON.stringify(read[0].message)).toBe(JSON.stringify(message));
});

it("adds nothing for a turn whose time ended after another turn took the conversation", async () => {
  const { owner, tripId } = await tripWithEditor();
  const hi = [
    { kind: "model" as const, message: { role: "user", content: "Hi" } },
  ];
  const { conversationId, first } = await as(owner, async (tx) => {
    const conversation = await conversations.current(tx, tripId);
    if (!conversation) throw new Error("No conversation.");
    const turn = await conversations.takeTurn(tx, conversation.id, 60);
    if (!turn) throw new Error("No turn.");
    return { conversationId: conversation.id, first: turn };
  });
  await db
    .update(assistantConversations)
    .set({ turnExpiresAt: new Date(Date.now() - 1000) })
    .where(eq(assistantConversations.id, conversationId));

  await as(owner, async (tx) => {
    const second = await conversations.takeTurn(tx, conversationId, 60);
    if (!second) throw new Error("No second turn.");
    expect(await messages.append(tx, conversationId, second, hi)).toBe(1);
    expect(await conversations.releaseTurn(tx, conversationId, second)).toBe(
      true,
    );
    expect(await messages.append(tx, conversationId, first, hi)).toBeNull();
  });
});

it("lets only a turn's own user stop it, and stops no later turn", async () => {
  const { owner, editor, tripId } = await tripWithEditor();
  const conversationId = await as(owner, async (tx) => {
    const conversation = await conversations.current(tx, tripId);
    if (!conversation) throw new Error("No conversation.");
    return conversation.id;
  });
  const take = () =>
    as(owner, async (tx) => {
      const turn = await conversations.takeTurn(tx, conversationId, 60);
      if (!turn) throw new Error("No turn.");
      return turn;
    });
  const stop = (userId: string, turn: string) =>
    as(userId, (tx) => conversations.stopTurn(tx, conversationId, turn));
  const isStopped = (turn: string) =>
    as(owner, (tx) => conversations.turnStopped(tx, conversationId, turn));

  const first = await take();
  expect(await stop(editor, first)).toBe(false);
  expect(await isStopped(first)).toBe(false);
  expect(await stop(owner, first)).toBe(true);
  expect(await isStopped(first)).toBe(true);

  await as(owner, (tx) => conversations.releaseTurn(tx, conversationId, first));
  const second = await take();
  expect(await stop(owner, first)).toBe(false);
  expect(await isStopped(second)).toBe(false);
});

it("accepts a proposal once when it is accepted twice", async () => {
  const { owner, tripId } = await tripWithEditor();
  const { changeId } = await talk(owner, tripId);
  let applied = 0;

  const accept = () =>
    as(owner, async (tx) => {
      const decided = await changes.decide(tx, changeId, "accept");
      if (decided) applied += 1;
      return decided;
    });
  const results = await Promise.all([accept(), accept()]);
  expect(results.filter(Boolean)).toHaveLength(1);
  expect(await accept()).toBeNull();
  expect(applied).toBe(1);

  const failed = new Error("The save failed.");
  const { changeId: other } = await talk(owner, tripId);
  await expect(
    as(owner, async (tx) => {
      await changes.decide(tx, other, "accept");
      throw failed;
    }),
  ).rejects.toBe(failed);
  expect(await as(owner, (tx) => changes.get(tx, other))).toMatchObject({
    status: "pending",
  });
});
