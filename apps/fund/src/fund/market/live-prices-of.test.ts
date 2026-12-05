import { describe, expect, it } from "vitest";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { livePricesOf } from "./live-prices-of.ts";

const THURSDAY_CLOSE = new Date("2026-06-04T21:00:00Z");
const FRIDAY_NOON = new Date("2026-06-05T16:00:00Z");
const FRIDAY_CLOSE = new Date("2026-06-05T21:00:00Z");
const CLOSES = [
  ["2026-06-03", 100],
  ["2026-06-04", 101],
  ["2026-06-05", 102],
] as const;

describe("livePricesOf", () => {
  it("asks the source once until the next session closes", async () => {
    const provider = fakeMarketProvider({ closes: { NVDA: CLOSES } });
    const live = livePricesOf(provider);
    const want = { symbol: "NVDA", from: "2026-06-01" };
    await live({ ...want, now: THURSDAY_CLOSE });
    const later = await livePricesOf(provider)({ ...want, now: FRIDAY_NOON });
    expect(later?.bars.at(-1)?.date).toBe("2026-06-04");
    expect(provider.calls).toHaveLength(1);

    const next = await live({ ...want, now: FRIDAY_CLOSE });
    expect(next?.bars.at(-1)?.date).toBe("2026-06-05");
    expect(provider.calls).toHaveLength(2);
  });

  it("asks again a minute after the source did not answer", async () => {
    const provider = fakeMarketProvider({ failing: ["NVDA"] });
    const live = livePricesOf(provider);
    const at = (ms: number) => ({
      symbol: "NVDA",
      from: "2026-06-01",
      now: new Date(FRIDAY_NOON.getTime() + ms),
    });
    await expect(live(at(0))).rejects.toThrow();
    await expect(live(at(30_000))).rejects.toThrow();
    expect(provider.calls).toHaveLength(1);
    await expect(live(at(60_000))).rejects.toThrow();
    expect(provider.calls).toHaveLength(2);
  });
});
