import { describe, expect, it } from "vitest";
import { GET } from "./route.ts";

const TEAM_SESSION = "2b6fadfc-bba9-48ea-9250-6ad91cf25621";
const url = `https://fund.test/api/team-sessions/${TEAM_SESSION}/message-log`;
const ctx = { params: Promise.resolve({ teamSessionId: TEAM_SESSION }) };

describe("the message log of a running session", () => {
  it("denies a read that no page of the app sent", async () => {
    const elsewhere = await GET(
      new Request(url, { headers: { "Sec-Fetch-Site": "cross-site" } }),
      ctx,
    );
    const unmarked = await GET(new Request(url), ctx);

    expect(elsewhere.status).toBe(403);
    expect(unmarked.status).toBe(403);
  });

  it("denies a read with no sign-in session", async () => {
    const response = await GET(
      new Request(url, { headers: { "Sec-Fetch-Site": "same-origin" } }),
      ctx,
    );

    expect(response.status).toBe(401);
  });
});
