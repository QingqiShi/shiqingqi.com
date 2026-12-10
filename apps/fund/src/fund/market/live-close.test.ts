import { describe, expect, it } from "vitest";
import { inNewYork } from "../testing/set-new-york-clock.ts";
import { liveClose } from "./live-close.ts";
import type { LiveQuote, QuotePrice } from "./types.ts";

const WEDNESDAY = "2026-06-03";
const TUESDAY = "2026-06-02";
const SATURDAY = "2026-06-06";

const at = (date: string, time: string, price: number): QuotePrice => ({
  price,
  time: inNewYork(date, time).toISOString(),
});

const quote = (prices: Partial<Omit<LiveQuote, "symbol">>): LiveQuote => ({
  symbol: "AAPL",
  marketState: null,
  pre: null,
  regular: null,
  post: null,
  ...prices,
});

describe("what a quote writes into today's row", () => {
  it("is the pre-market price, provisional, before the open, and nothing for a stock with no pre-market trade today", () => {
    const now = inNewYork(WEDNESDAY, "08:15");
    const yesterday = {
      marketState: "pre" as const,
      regular: at(TUESDAY, "16:00", 200),
      post: at(TUESDAY, "19:59", 201),
    };
    expect(
      liveClose(quote({ ...yesterday, pre: at(WEDNESDAY, "08:10", 203) }), now),
    ).toEqual({ date: WEDNESDAY, close: 203, provisional: true });
    expect(liveClose(quote(yesterday), now)).toBeNull();
  });

  it("is the regular price, provisional in the regular session and final once it has ended, and never the post-market price", () => {
    const pre = at(WEDNESDAY, "09:00", 203);
    expect(
      liveClose(
        quote({
          marketState: "regular",
          pre,
          regular: at(WEDNESDAY, "11:02", 205),
        }),
        inNewYork(WEDNESDAY, "11:03"),
      ),
    ).toEqual({ date: WEDNESDAY, close: 205, provisional: true });
    expect(
      liveClose(
        quote({
          marketState: "post",
          pre,
          regular: at(WEDNESDAY, "16:00", 206),
          post: at(WEDNESDAY, "19:30", 210),
        }),
        inNewYork(WEDNESDAY, "19:31"),
      ),
    ).toEqual({ date: WEDNESDAY, close: 206, provisional: false });
  });

  it("knows a half-day's early close from the market state, and with no state goes by the 16:00 close", () => {
    // The day after Thanksgiving, whose regular session closes at 13:00 EST (18:00Z).
    expect(
      liveClose(
        quote({
          marketState: "post",
          regular: { price: 207, time: "2026-11-27T18:00:00.000Z" },
        }),
        new Date("2026-11-27T18:05:00Z"),
      ),
    ).toMatchObject({ provisional: false });
    const noState = quote({ regular: at(WEDNESDAY, "15:59", 208) });
    expect(liveClose(noState, inNewYork(WEDNESDAY, "15:59"))).toMatchObject({
      provisional: true,
    });
    expect(liveClose(noState, inNewYork(WEDNESDAY, "16:00"))).toMatchObject({
      provisional: false,
    });
  });

  it("is nothing on a day that is not a trading day", () => {
    expect(
      liveClose(
        quote({
          marketState: "closed",
          regular: at(SATURDAY, "11:00", 205),
        }),
        inNewYork(SATURDAY, "11:01"),
      ),
    ).toBeNull();
  });
});
