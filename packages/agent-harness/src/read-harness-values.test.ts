import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readHarnessValues } from "./read-harness-values.ts";

vi.mock(import("./seeded-values.ts"), () => ({
  seededValues: () => ({ "prompt/role": "Seeded.", "prompt/new": "New." }),
}));

const fetched = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetched);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  fetched.mockReset();
});

function connect() {
  vi.stubEnv("AGENTS_APP_URL", "http://agents.invalid");
  vi.stubEnv("AGENTS_READ_SECRET", "secret");
}

it("gives the seeded values when the Agents app is not set up", async () => {
  vi.stubEnv("AGENTS_APP_URL", "");
  expect(await readHarnessValues("cook")).toEqual({
    "prompt/role": "Seeded.",
    "prompt/new": "New.",
  });
  expect(fetched).not.toHaveBeenCalled();
});

it("keeps the values that it read last while the Agents app does not answer", async () => {
  connect();
  fetched.mockResolvedValueOnce(
    Response.json({ values: { "prompt/role": "Edited." } }),
  );
  const values = { "prompt/role": "Edited.", "prompt/new": "New." };
  expect(await readHarnessValues("chef")).toEqual(values);
  vi.advanceTimersByTime(60_000);
  fetched.mockRejectedValue(new Error("offline"));
  expect(await readHarnessValues("chef")).toEqual(values);
});

it("asks again after one failure", async () => {
  connect();
  fetched
    .mockRejectedValueOnce(new Error("timeout"))
    .mockResolvedValueOnce(
      Response.json({ values: { "prompt/role": "Edited." } }),
    );
  expect((await readHarnessValues("waiter"))["prompt/role"]).toBe("Edited.");
});

it("throws when no read ever succeeds, and does not run the agent without the user's edits", async () => {
  connect();
  fetched.mockResolvedValue(new Response("no", { status: 500 }));
  await expect(readHarnessValues("baker")).rejects.toThrow("status 500");
});
