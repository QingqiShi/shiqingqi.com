import { afterEach, describe, expect, it, vi } from "vitest";
import YahooFinance from "yahoo-finance2";
import { liveSourceProvider } from "./live-source-provider.ts";

afterEach(() => {
  vi.useRealTimers();
});

function providerAnswering(answers: { news: { title: string }[] }[]) {
  const yf = new YahooFinance({ suppressNotices: ["yahooSurvey"] });
  const search = vi
    .spyOn(yf, "search")
    .mockImplementation(() => Promise.resolve(answers.shift()));
  return { provider: liveSourceProvider({ yf }), search };
}

describe("liveSourceProvider news", () => {
  it("asks again when the source answers a search with no stories, and gives the stories once it has them", async () => {
    vi.useFakeTimers();
    const { provider, search } = providerAnswering([
      { news: [] },
      { news: [{ title: "Back" }] },
    ]);

    const body = provider.news("GEV");
    await vi.runAllTimersAsync();

    expect(JSON.parse(await body)).toEqual({ news: [{ title: "Back" }] });
    expect(search).toHaveBeenCalledTimes(2);
  });

  it("fails when every answer has no stories, so that the stored stories stay", async () => {
    vi.useFakeTimers();
    const { provider } = providerAnswering([
      { news: [] },
      { news: [] },
      { news: [] },
    ]);

    const body = provider.searchNews("stocks");
    const failed = expect(body).rejects.toThrow("gave no stories");
    await vi.runAllTimersAsync();
    await failed;
  });
});
