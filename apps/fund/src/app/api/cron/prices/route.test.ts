import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route.ts";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the daily price job", () => {
  it("refuses a call without the cron secret", async () => {
    vi.stubEnv("CRON_SECRET", "cron-secret");
    const url = "https://fund.test/api/cron/prices";

    const anonymous = await GET(new Request(url));
    const wrong = await GET(
      new Request(url, { headers: { Authorization: "Bearer not-it" } }),
    );

    expect(anonymous.status).toBe(401);
    expect(wrong.status).toBe(401);
  });

  it("refuses every call when no secret is set", async () => {
    vi.stubEnv("CRON_SECRET", "");

    const response = await GET(
      new Request("https://fund.test/api/cron/prices", {
        headers: { Authorization: "Bearer " },
      }),
    );

    expect(response.status).toBe(401);
  });
});
