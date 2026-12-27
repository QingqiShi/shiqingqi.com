import { describe, expect, it } from "vitest";
import { POST } from "./route.ts";

const save = (origin: string) =>
  POST(
    new Request("https://agents.test/api/values", {
      method: "POST",
      headers: { Host: "agents.test", Origin: origin },
      body: JSON.stringify({
        agentId: "assistant",
        changes: [{ key: "model", value: "small" }],
      }),
    }),
  );

describe("saving values", () => {
  it("denies a request from another site", async () => {
    expect((await save("https://evil.test")).status).toBe(403);
  });

  it("denies a request with no sign-in session", async () => {
    expect((await save("https://agents.test")).status).toBe(401);
  });
});
