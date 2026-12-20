import { PDFDocument } from "@cantoo/pdf-lib";
import { PGlite } from "@electric-sql/pglite";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { emptyUse } from "#src/ai/empty-use.ts";
import { conversationMessages } from "#src/assistant/agent/conversation-messages.ts";
import type {
  FileReader,
  ReadPart,
} from "#src/assistant/agent/files/file-agent.ts";
import { tripView } from "#src/assistant/agent/trip-view.ts";
import {
  MAX_PDF_BYTES,
  PASTED_TEXT_NAMES,
} from "#src/assistant/check-attachments.ts";
import { conversations } from "#src/assistant/store/conversations.ts";
import { messages } from "#src/assistant/store/messages.ts";
import type { StreamLine } from "#src/assistant/types.ts";
import { tripsAuthStore } from "#src/auth/trips-auth-store.ts";
import { tripsSessionCookie } from "#src/auth/trips-session-cookie.ts";
import { users } from "#src/db/auth-schema.ts";
import { schema } from "#src/db/schema.ts";
import { TRIPS_MIGRATIONS_FOLDER } from "#src/db/trips-migrations-folder.ts";
import type { TripsDb } from "#src/db/types.ts";
import { asViewer } from "#src/trips/as-viewer.ts";
import sampleTrip from "#src/trips/sample-trip.json";
import { conversationSummary } from "./conversation-summary.ts";
import { makeAssistantRoutes } from "./make-assistant-routes.ts";

type StreamPart =
  Awaited<
    ReturnType<MockLanguageModelV4["doStream"]>
  >["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;
type Prompt = Parameters<MockLanguageModelV4["doStream"]>[0]["prompt"];

const ORIGIN = "http://localhost:3000";
const END = "SENTINEL-end-of-the-text-7f3a";
const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

let client: PGlite;
let db: TripsDb;
let userId: string;
let token: string;
let tripId: string;
const pending: Promise<unknown>[] = [];
const prompts: Prompt[] = [];

interface Call {
  toolName: string;
  input: unknown;
}
/** What the model does in each step of a turn: the tools that it calls. After the last entry it answers. */
let script: (() => Call[] | Promise<Call[]>)[] = [];
let readerParts: ReadPart[] = [];

function scriptedModel() {
  let step = 0;
  return new MockLanguageModelV4({
    doStream: async ({ prompt }) => {
      prompts.push(prompt);
      const calls = (await script.at(step)?.()) ?? [];
      step += 1;
      const parts: StreamPart[] =
        calls.length > 0
          ? [
              ...calls.map(({ toolName, input }): StreamPart => ({
                type: "tool-call",
                toolCallId: `call_${crypto.randomUUID()}`,
                toolName,
                input: JSON.stringify(input),
              })),
              {
                type: "finish",
                usage,
                finishReason: { unified: "tool-calls", raw: "tool_use" },
              },
            ]
          : [
              { type: "text-start", id: "t" },
              { type: "text-delta", id: "t", delta: "Done." },
              { type: "text-end", id: "t" },
              {
                type: "finish",
                usage,
                finishReason: { unified: "stop", raw: "end_turn" },
              },
            ];
      return { stream: convertArrayToReadableStream(parts) };
    },
  });
}

/** A reading sub-agent that reads the first 20 pages of its first file and says so. */
const fileReader: FileReader = async ({ files, read }) => {
  readerParts.push(await read({ name: files[0].name, pages: "1-20" }));
  return { status: "ok", answer: "The reader's answer.", use: emptyUse() };
};

const routes = makeAssistantRoutes({
  getDb: () => db,
  summaryModel: () => null,
  turnModel: scriptedModel,
  fileReader: () => fileReader,
  skills: () => Promise.resolve([]),
  afterResponse: (task) => {
    pending.push(task());
  },
  now: () => new Date(),
});

async function post(body: BodyInit, json = false) {
  const response = await routes.send(
    new Request(`${ORIGIN}/api/assistant/send`, {
      method: "POST",
      headers: {
        Origin: ORIGIN,
        Cookie: `${tripsSessionCookie.name}=${token}`,
        ...(json && { "Content-Type": "application/json" }),
      },
      body,
    }),
  );
  const lines =
    response.status === 200
      ? (await response.text())
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line) as StreamLine)
      : [];
  await Promise.all(pending);
  return { status: response.status, response, lines };
}

function form(text: string, files: readonly File[]) {
  const body = new FormData();
  body.set("tripId", tripId);
  body.set("text", text);
  for (const file of files) body.append("file", file);
  return body;
}

function image(width: number, height: number, name: string) {
  return sharp({
    create: { width, height, channels: 3, background: "#336699" },
  })
    .png()
    .toBuffer()
    .then(
      (bytes) => new File([new Uint8Array(bytes)], name, { type: "image/png" }),
    );
}

async function pdf(pages: number, name = "train.pdf") {
  const document = await PDFDocument.create();
  for (let page = 0; page < pages; page += 1) document.addPage([200, 200]);
  return new File([await document.save()], name, { type: "application/pdf" });
}

const promptFile = z.object({
  type: z.literal("file"),
  mediaType: z.string(),
  data: z.object({ data: z.union([z.string(), z.instanceof(Uint8Array)]) }),
});

/** The bytes of each file that a prompt holds, in a user's message or in the result of a tool. */
function filesIn(prompt: Prompt): { mediaType: string; bytes: Buffer }[] {
  const found: { mediaType: string; bytes: Buffer }[] = [];
  const walk = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (typeof value !== "object" || value === null) return;
    const file = promptFile.safeParse(value);
    if (!file.success) {
      Object.values(value).forEach(walk);
      return;
    }
    const { data } = file.data.data;
    found.push({
      mediaType: file.data.mediaType,
      bytes:
        typeof data === "string"
          ? Buffer.from(data, "base64")
          : Buffer.from(data),
    });
  };
  walk(prompt);
  return found;
}

async function dinnerTime() {
  const trip = await asViewer(db, userId, (tx) => tripView.read(tx, tripId));
  return trip?.days[0].events.find((event) => event.id === "m0dinner")?.time;
}

async function laterDinner(): Promise<Call[]> {
  const trip = await asViewer(db, userId, (tx) => tripView.read(tx, tripId));
  return [
    {
      toolName: "change_trip",
      input: {
        askFirst: false,
        version: trip && tripView.version(trip),
        summary: "Later dinner",
        ops: [{ op: "setEvent", id: "m0dinner", fields: { time: "21:00" } }],
      },
    },
  ];
}

async function storedRows() {
  return asViewer(db, userId, async (tx) => {
    const open = await conversations.current(tx, tripId);
    if (!open) throw new Error("No conversation.");
    return messages.read(tx, open.id);
  });
}

beforeAll(async () => {
  // The memory tool is made from the provider, which asks for a key. The stub model calls no API.
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key-never-sent");
  client = await PGlite.create();
  db = drizzle({ client, schema });
  await migrate(drizzle({ client }), {
    migrationsFolder: TRIPS_MIGRATIONS_FOLDER,
  });
});

afterAll(() => client.close());

beforeEach(async () => {
  prompts.length = 0;
  script = [];
  readerParts = [];
  userId = crypto.randomUUID();
  await db
    .insert(users)
    .values({ id: userId, email: `${crypto.randomUUID()}@example.com` });
  token = await db.transaction((tx) =>
    tripsAuthStore.createSession(tx, {
      userId,
      userAgent: "test",
      now: new Date(),
      maxAgeSeconds: tripsSessionCookie.maxAgeSeconds,
    }),
  );
  tripId = await asViewer(db, userId, async (tx) => {
    const [{ id }] = await tx
      .select({ id: sql<string>`id` })
      .from(
        sql`public.trips_create(${JSON.stringify(sampleTrip)}::jsonb) as id`,
      );
    return id;
  });
});

it("gives the model the whole of a long pasted text, and saves the change that the user asked for", async () => {
  const pasted = `请把下面的行程加进去。${"第一天：从酒店坐地铁2号线到老城区，步行10分钟到咖啡馆。".repeat(90)}${END}`;
  script = [laterDinner];

  const { status, lines } = await post(
    JSON.stringify({ tripId, text: pasted, locale: "zh" }),
    true,
  );

  expect(status).toBe(200);
  expect(lines.at(-1)).toEqual({ type: "done", status: "ok" });
  const [file] = filesIn(prompts[0]);
  expect(file.mediaType).toBe("text/plain");
  expect(file.bytes.toString("utf8")).toBe(pasted);
  expect(await dinnerTime()).toBe("21:00");

  const rows = await storedRows();
  expect(rows[0].attachments).toMatchObject({
    files: [{ name: PASTED_TEXT_NAMES.zh, kind: "text", chars: pasted.length }],
  });
  expect(JSON.stringify(rows)).not.toContain(END);
  const said = conversationSummary.said(
    await asViewer(db, userId, async (tx) => {
      const open = await conversations.current(tx, tripId);
      if (!open) throw new Error("No conversation.");
      return conversationMessages.read(tx, open.id);
    }),
  );
  expect(said).not.toContain(END);
});

it("gives the model a part of each large file, and the rest when it reads it", async () => {
  const long = `${"A line of the plan. ".repeat(1500)}${END}`;
  const text = new File([long], "Pasted text", { type: "text/plain" });
  script = [
    () => [
      { toolName: "read_file", input: { name: "train.pdf", pages: "9-12" } },
      {
        toolName: "read_file",
        input: { name: "Pasted text", offset: long.length - 100 },
      },
      {
        toolName: "read_file",
        input: {
          name: "long.png",
          region: { left: 0, top: 5000, width: 600, height: 400 },
        },
      },
    ],
  ];

  const { status, lines } = await post(
    form("Add these", [
      await pdf(12),
      text,
      await image(600, 6000, "long.png"),
    ]),
  );

  expect(status).toBe(200);
  expect(lines.at(-1)).toEqual({ type: "done", status: "ok" });
  const first = filesIn(prompts[0]);
  expect(first.map(({ mediaType }) => mediaType)).toEqual([
    "text/plain",
    "image/jpeg",
  ]);
  expect(first[0].bytes.toString("utf8")).toBe(long.slice(0, 2000));
  expect(await sharp(first[1].bytes).metadata()).toMatchObject({
    width: 257,
    height: 2576,
  });
  expect(JSON.stringify(prompts[0])).toMatch(/train\.pdf.{0,40}12 pages/);

  const read = filesIn(prompts[1]).slice(first.length);
  expect(read.map(({ mediaType }) => mediaType)).toEqual([
    "application/pdf",
    "image/jpeg",
  ]);
  expect((await PDFDocument.load(read[0].bytes)).getPageCount()).toBe(4);
  expect(await sharp(read[1].bytes).metadata()).toMatchObject({
    width: 600,
    height: 400,
  });
  expect(JSON.stringify(prompts[1])).toContain(END);

  const rows = JSON.stringify(await storedRows());
  expect(rows).not.toContain(read[0].bytes.toString("base64").slice(0, 200));
  expect(rows).not.toContain(read[1].bytes.toString("base64").slice(0, 200));
});

it("keeps one name for one file in a conversation, and reads a file of an earlier turn again", async () => {
  const one = "First paste. ".repeat(200);
  const two = "Second paste. ".repeat(200);
  await post(JSON.stringify({ tripId, text: one }), true);
  script = [
    () => [
      { toolName: "read_file", input: { name: "Pasted text", limit: 50 } },
    ],
  ];

  const { status } = await post(JSON.stringify({ tripId, text: two }), true);

  expect(status).toBe(200);
  const rows = await storedRows();
  expect(rows.flatMap((row) => row.attachments ?? [])).toMatchObject([
    { files: [{ name: "Pasted text" }] },
    { files: [{ name: "Pasted text (2)" }] },
  ]);
  expect(JSON.stringify(prompts.at(-1)?.at(-1))).toContain(one.slice(0, 50));
});

it("lets a sub-agent read a file, and gives the model only its answer", async () => {
  script = [
    () => [
      {
        toolName: "reading_agent",
        input: { files: ["train.pdf"], task: "List every booking." },
      },
    ],
  ];

  const { status } = await post(form("What is in it?", [await pdf(30)]));

  expect(status).toBe(200);
  const [part] = readerParts;
  if (!("file" in part)) throw new Error("The reader got no file.");
  expect((await PDFDocument.load(part.file.data)).getPageCount()).toBe(20);
  expect(filesIn(prompts[1])).toEqual([]);
  expect(JSON.stringify(prompts[1])).toContain("The reader's answer.");
});

it("sends a message that is only a PDF too long for it as a message that names the file", async () => {
  const { status } = await post(form("", [await pdf(30)]));

  expect(status).toBe(200);
  const said = prompts[0].findLast(({ role }) => role === "user");
  expect(JSON.stringify(said?.content)).toContain("train.pdf");
});

it("denies more than 4 attachments, a PDF over 3 MB, more than 4 MB in all, and a file that cannot be opened", async () => {
  const small = await image(8, 8, "small.png");
  const five = await post(form("", [small, small, small, small, small]));
  expect(five.status).toBe(400);
  expect(await five.response.json()).toEqual({
    error: "too_many_attachments",
  });

  const filler = new Uint8Array(MAX_PDF_BYTES + 1);
  filler.set(new TextEncoder().encode("%PDF-1.4 "));
  const bigPdf = await post(
    form("", [new File([filler], "big.pdf", { type: "application/pdf" })]),
  );
  expect(bigPdf.status).toBe(413);

  const tooMuch = await post(
    form(
      "",
      ["a", "b", "c"].map(
        (name) =>
          new File(["x".repeat(1_500_000)], name, { type: "text/plain" }),
      ),
    ),
  );
  expect(tooMuch.status).toBe(413);

  const unknown = await post(
    form("", [new File(["MZ binary"], "tool.exe", { type: "image/png" })]),
  );
  expect(unknown.status).toBe(400);

  const broken = await post(
    form("", [
      new File(["%PDF-1.4 not a real file"], "locked.pdf", {
        type: "application/pdf",
      }),
    ]),
  );
  expect(broken.status).toBe(400);
  expect(await broken.response.json()).toEqual({
    error: "attachment_unreadable",
  });
  expect(prompts).toEqual([]);
});
