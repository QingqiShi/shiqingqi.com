import { describe, expect, it } from "vitest";
import { z } from "zod";
import { makeSignedCookie } from "./make-signed-cookie.ts";

const now = new Date("2026-10-10T12:00:00Z");
const schema = z.object({ challenge: z.string() });
const payload = { challenge: "abc" };
const cookie = makeSignedCookie({
  name: "app_challenge",
  maxAgeSeconds: 5 * 60,
  schema,
});

describe("makeSignedCookie", () => {
  it("verifies what it signed until the max age", () => {
    const signed = cookie.sign(payload, "secret", now);

    expect(cookie.verify(signed, "secret", now)).toEqual(payload);
    expect(
      cookie.verify(signed, "secret", new Date(now.getTime() + 5 * 60 * 1000)),
    ).toBeNull();
  });

  it("rejects another secret, a changed payload and another cookie's value", () => {
    const signed = cookie.sign(payload, "secret", now);
    const [, signature] = signed.split(".");
    const forged = `${Buffer.from(
      JSON.stringify({ payload: { challenge: "xyz" }, exp: 9e15 }),
    ).toString("base64url")}.${signature}`;
    const other = makeSignedCookie({
      name: "app_other",
      maxAgeSeconds: 5 * 60,
      schema,
    });

    expect(cookie.verify(signed, "other", now)).toBeNull();
    expect(cookie.verify(forged, "secret", now)).toBeNull();
    expect(cookie.verify("garbage", "secret", now)).toBeNull();
    expect(other.verify(signed, "secret", now)).toBeNull();
  });
});
