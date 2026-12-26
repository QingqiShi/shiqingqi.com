import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readHarnessEdits } from "./read-harness-edits.ts";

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

it("asks nobody when the Agents app is not set up", async () => {
  vi.stubEnv("AGENTS_APP_URL", "");
  expect(await readHarnessEdits("cook")).toEqual({});
  expect(fetched).not.toHaveBeenCalled();
});

it("keeps the edits that it read last while the Agents app does not answer", async () => {
  connect();
  const edits = { "prompt/role": "You are a chef." };
  fetched.mockResolvedValueOnce(Response.json({ edits }));
  expect(await readHarnessEdits("chef")).toEqual(edits);
  vi.advanceTimersByTime(60_000);
  fetched.mockRejectedValueOnce(new Error("offline"));
  expect(await readHarnessEdits("chef")).toEqual(edits);
});

it("falls back to the code when the first read fails", async () => {
  connect();
  fetched.mockResolvedValueOnce(new Response("no", { status: 500 }));
  expect(await readHarnessEdits("baker")).toEqual({});
});
