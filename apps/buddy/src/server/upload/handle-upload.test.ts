import { generateKeyPairSync, type KeyObject } from "node:crypto";
import { makeSigner } from "@tuja/server-auth/make-signer";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import type { UsageDay } from "#src/pet/types.ts";
import {
  createBuddyTestKit,
  TEST_SECRET,
} from "#src/testing/create-buddy-test-kit.ts";
import { sampleUpload } from "#src/testing/sample-upload.ts";
import { macStore } from "../macs/mac-store.ts";
import { signedMacKey } from "../macs/signed-mac-key.ts";
import { parseSnapshot } from "../snapshot/parse-snapshot.ts";
import { readPetState } from "../snapshot/read-pet-state.ts";
import { buddyKeys } from "../store/buddy-keys.ts";
import { handleUpload, MAX_UPLOAD_BYTES } from "./handle-upload.ts";
import type { ModelUsage, UploadBody } from "./upload-body-schema.ts";
import { rawPublicKey, signUpload } from "./verify-upload-signature.ts";

const USER = "qingqi";

type Kit = Awaited<ReturnType<typeof createBuddyTestKit>>;

let kit: Kit;
let userId: string;
let mac: string;
const macKeyPair = generateKeyPairSync("ed25519");

function encode(value: unknown) {
  return new TextEncoder().encode(JSON.stringify(value));
}

function bodyOf(overrides: Partial<UploadBody> = {}) {
  return encode(
    sampleUpload({
      at: kit.clock.now,
      days: [{ day: "2026-11-07", tokens: 100, costUsd: 1 }],
      ...overrides,
    }),
  );
}

function signedRequest({
  body = bodyOf(),
  privateKey = macKeyPair.privateKey,
  sentBody = body,
  macId = mac,
}: {
  body?: Uint8Array;
  privateKey?: KeyObject;
  sentBody?: Uint8Array;
  macId?: string;
} = {}) {
  const headers = signUpload({
    publicId: USER,
    mac: macId,
    privateKey,
    body,
  });
  return new Request(`https://buddy.test/api/v1/u/${USER}/upload`, {
    method: "POST",
    headers,
    body: Buffer.from(sentBody),
  });
}

function upload(request: Request) {
  return handleUpload(request, USER, {
    kv: kit.kv,
    secret: TEST_SECRET,
    now: () => kit.clock.now,
  });
}

async function days(): Promise<UsageDay[]> {
  return (await readPetState(kit.kv, USER))?.days ?? [];
}

beforeEach(async () => {
  kit = await createBuddyTestKit();
  userId = await kit.addAccount(USER);
  const publicKey = rawPublicKey(macKeyPair.publicKey);
  ({ macId: mac } = await macStore.connect(kit.db, {
    userId,
    publicKey,
    name: "MacBook Pro",
    now: new Date(kit.clock.now),
  }));
  await kit.registry.connect({
    macId: mac,
    userId,
    publicId: USER,
    publicKey,
  });
});

afterEach(async () => {
  await kit.db.close();
});

describe("handleUpload", () => {
  it("stores a correctly signed upload, and answers with the page care counts", async () => {
    await kit.kv.incrementBy([[buddyKeys.carePatted(USER), 3]]);
    const response = await upload(signedRequest());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      pageCare: { watered: 0, patted: 3 },
      visitors: { fed: 0, patted: 3 },
    });
    expect(await readPetState(kit.kv, USER)).toMatchObject({
      updatedAt: kit.clock.now,
      days: [{ day: "2026-11-07", tokens: 100, costUsd: 1 }],
    });
  });

  it("stores an upload for a private page, which only its owner reads", async () => {
    await kit.registry.setVisibility({
      userId,
      publicId: USER,
      isPublic: false,
    });
    expect((await upload(signedRequest())).status).toBe(200);
    expect(await readPetState(kit.kv, USER)).toBeNull();
    expect(
      await readPetState(kit.kv, USER, { includePrivate: true }),
    ).toMatchObject({ updatedAt: kit.clock.now });
  });

  it("never shrinks a day that the Mac sent before", async () => {
    await upload(
      signedRequest({
        body: bodyOf({
          days: [
            { day: "2026-11-06", tokens: 100, costUsd: 1 },
            { day: "2026-11-07", tokens: 50, costUsd: 3 },
          ],
        }),
      }),
    );
    kit.clock.now += 5 * 60_000;
    expect(
      (
        await upload(
          signedRequest({
            body: bodyOf({
              days: [
                { day: "2026-11-06", tokens: 90, costUsd: 0.5 },
                { day: "2026-11-07", tokens: 70, costUsd: 1 },
              ],
            }),
          }),
        )
      ).status,
    ).toBe(200);
    // A day's cost is the Mac's price of its tokens, so it goes with the upload that has the whole day.
    expect(await days()).toEqual([
      { day: "2026-11-06", tokens: 100, costUsd: 1 },
      { day: "2026-11-07", tokens: 70, costUsd: 1 },
    ]);
  });

  it("keeps a day's models through an upload that leaves them out, and out of the public read", async () => {
    const day = { day: "2026-11-07", tokens: 100, costUsd: 1 };
    // A model id that is also a property of every object.
    const inherited: ModelUsage = [1, 0, 0, 0, 0, 1];
    await upload(
      signedRequest({
        body: bodyOf({
          days: [
            {
              ...day,
              models: {
                "claude-opus-5-5": [10, 20, 60, 6, 4, 2],
                constructor: inherited,
              },
            },
          ],
        }),
      }),
    );
    kit.clock.now += 5 * 60_000;
    await upload(
      signedRequest({
        body: bodyOf({
          days: [
            {
              ...day,
              models: { "claude-opus-5-5": [5, 30, 60, 6, 4, 3] },
            },
          ],
        }),
      }),
    );
    kit.clock.now += 5 * 60_000;
    expect((await upload(signedRequest())).status).toBe(200);

    const snapshot = parseSnapshot(
      await kit.kv.get(buddyKeys.macSnapshot(mac)),
    );
    expect(snapshot?.days).toEqual([
      {
        ...day,
        models: {
          "claude-opus-5-5": [10, 30, 60, 6, 4, 3],
          constructor: inherited,
        },
      },
    ]);
    expect(await days()).toEqual([day]);
  });

  it.each([
    [
      "another key",
      () =>
        signedRequest({
          privateKey: generateKeyPairSync("ed25519").privateKey,
        }),
    ],
    [
      "a changed body",
      () =>
        signedRequest({
          sentBody: bodyOf({ macCare: { watered: 99, patted: 0 } }),
        }),
    ],
    [
      "a mac id that has no key",
      () => signedRequest({ macId: "mac-unknown00" }),
    ],
    [
      "an `at` older than two minutes",
      () =>
        signedRequest({ body: bodyOf({ at: kit.clock.now - 2 * 60_000 - 1 }) }),
    ],
  ])("refuses an upload with %s", async (_name, request) => {
    expect((await upload(request())).status).toBe(401);
    expect(await days()).toEqual([]);
  });

  it("does not trust a key entry that was signed without the server secret", async () => {
    const attacker = generateKeyPairSync("ed25519");
    await kit.kv.set(
      buddyKeys.macKey(mac),
      signedMacKey.sign(
        {
          macId: mac,
          userId,
          publicId: USER,
          publicKey: rawPublicKey(attacker.publicKey),
        },
        "a-guessed-secret",
      ),
    );
    expect(
      (await upload(signedRequest({ privateKey: attacker.privateKey }))).status,
    ).toBe(401);
    expect(await days()).toEqual([]);
  });

  it("refuses a replay, and an upload that is not newer than the last one", async () => {
    const request = signedRequest();
    const replay = request.clone();
    expect((await upload(request)).status).toBe(200);
    expect((await upload(replay)).status).toBe(401);

    kit.clock.now += 60_000;
    const older = bodyOf({
      at: kit.clock.now - 90_000,
      days: [{ day: "2026-11-07", tokens: 999, costUsd: 9 }],
    });
    expect((await upload(signedRequest({ body: older }))).status).toBe(401);
    expect(await days()).toEqual([
      { day: "2026-11-07", tokens: 100, costUsd: 1 },
    ]);
  });

  it("refuses a signed body with a key the schema does not know", async () => {
    const body = encode({
      ...sampleUpload({ at: kit.clock.now }),
      prTitle: "secret",
    });
    expect((await upload(signedRequest({ body }))).status).toBe(400);
    expect(await days()).toEqual([]);
  });

  it("refuses a body over the size limit", async () => {
    const body = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    expect((await upload(signedRequest({ body }))).status).toBe(413);
  });
});

describe("a Mac app that still sends the names from before the glossary", () => {
  const legacyBody = () => ({
    v: 1,
    at: kit.clock.now,
    tzOffsetMin: 0,
    firstDay: null,
    days: [{ day: "2026-11-07", tokens: 100, costUsd: 1 }],
    quota: {
      at: kit.clock.now,
      five: { pct: 40, resetsAt: null },
      week: { pct: 10, resetsAt: null },
      samples: [{ at: kit.clock.now, five: 40, week: 10 }],
    },
    github: null,
    merges: null,
    party: { number: 7, until: kit.clock.now + 1000 },
    growth: { highest: 3, levelUp: null },
    pet: { fed: 5, patted: 6 },
  });

  function legacyRequest(body: unknown) {
    const bytes = encode(body);
    const headers = signUpload({
      publicId: USER,
      mac,
      privateKey: macKeyPair.privateKey,
      body: bytes,
    });
    const legacyHeaders = new Headers(headers);
    legacyHeaders.set("Buddy-Machine", legacyHeaders.get("Buddy-Mac") ?? "");
    legacyHeaders.delete("Buddy-Mac");
    return new Request(`https://buddy.test/api/v1/u/${USER}/upload`, {
      method: "POST",
      headers: legacyHeaders,
      body: Buffer.from(bytes),
    });
  }

  it("is stored under the new names and answered with both", async () => {
    await kit.kv.incrementBy([[buddyKeys.legacyCareFed(USER), 4]]);
    const response = await upload(legacyRequest(legacyBody()));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      pageCare: { watered: 4, patted: 0 },
      visitors: { fed: 4, patted: 0 },
    });
    expect(await readPetState(kit.kv, USER)).toMatchObject({
      quota: { fiveHour: { pct: 40 }, sevenDay: { pct: 10 } },
      prCelebration: { number: 7 },
      level: { highest: 3 },
      macCare: { watered: 5, patted: 6 },
    });
  });

  it("is refused when a body mixes the old and the new names", async () => {
    const response = await upload(
      legacyRequest({ ...legacyBody(), macCare: { watered: 1, patted: 1 } }),
    );
    expect(response.status).toBe(400);
  });

  it("keeps the snapshot that Redis stored before the rename", async () => {
    await kit.kv.set(
      buddyKeys.macSnapshot(mac),
      JSON.stringify({ ...legacyBody(), receivedAt: kit.clock.now }),
    );
    expect(await readPetState(kit.kv, USER)).toMatchObject({
      level: { highest: 3 },
      macCare: { watered: 5, patted: 6 },
    });
  });

  it("is let in by a Mac key that was signed before the rename", async () => {
    const legacySigner = makeSigner({
      purpose: "buddy-mac-key-v1",
      schema: z.unknown(),
    });
    await kit.kv.set(
      buddyKeys.macKey(mac),
      legacySigner.sign(
        {
          machineId: mac,
          userId,
          name: USER,
          publicKey: rawPublicKey(macKeyPair.publicKey),
        },
        TEST_SECRET,
      ),
    );
    expect((await upload(signedRequest())).status).toBe(200);
  });
});
