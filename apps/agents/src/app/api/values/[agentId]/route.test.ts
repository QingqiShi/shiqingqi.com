import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route.ts";

afterEach(() => {
  vi.unstubAllEnvs();
});

const read = (headers: Record<string, string>) =>
  GET(new Request("https://agents.test/api/values/assistant", { headers }), {
    params: Promise.resolve({ agentId: "assistant" }),
  });

describe("reading an agent's values", () => {
  it("denies a request without the read secret", async () => {
    vi.stubEnv("AGENTS_READ_SECRET", "read-secret");

    expect((await read({})).status).toBe(401);
    expect((await read({ Authorization: "Bearer not-it" })).status).toBe(401);
  });

  it("denies every request when no secret is set", async () => {
    vi.stubEnv("AGENTS_READ_SECRET", "");

    expect((await read({ Authorization: "Bearer " })).status).toBe(401);
  });
});
