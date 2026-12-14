"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { useRouter } from "next/navigation";
import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { z } from "zod";
import { exchangeDate } from "../market/exchange-date.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { LiveValuation } from "../views/load-live-valuation.ts";
import { displayDate } from "./display-date.ts";
import { formatPercent } from "./format-percent.ts";
import { displayTime } from "./session-label.ts";

const POLL_MS = 60_000;

const answerSchema = z.object({
  live: z
    .object({
      phase: z.enum(["pre", "regular", "post"]),
      at: z.string(),
      nav: z.number(),
      cash: z.number(),
      cashWeightPct: z.number(),
      teamExpenses: z.number(),
      returnPct: z.number().nullable(),
      benchmark: z.number().nullable(),
      benchmarkPct: z.number().nullable(),
      benchmarkClose: z.string().nullable(),
      positions: z.array(
        z.object({
          symbol: z.string(),
          price: z.number().nullable(),
          value: z.number(),
          weightPct: z.number(),
          pnl: z.number(),
          pnlPct: z.number(),
        }),
      ),
      finalised: z.number(),
    })
    .nullable(),
});

async function fetchLive(): Promise<LiveValuation | null | undefined> {
  const response = await fetch("/api/live", { cache: "no-store" }).catch(
    () => null,
  );
  if (response === null || !response.ok) return undefined;
  const answer = answerSchema.safeParse(
    await response.json().catch(() => null),
  );
  return answer.success ? answer.data.live : undefined;
}

const LiveContext = createContext<LiveValuation | null>(null);

/** The fund at the latest prices once `/api/live` has answered; null until then and while the request fails. */
export function useLiveValuation(): LiveValuation | null {
  return use(LiveContext);
}

/**
 * Gives the page under it the fund at the latest prices. It fetches them
 * when the page opens, because the browser may have kept the page, and again
 * each minute while the page is in view. When the read stored a final close,
 * it reloads the page, so that the closes and the line include it. `book` is
 * the page's `bookStamp`: an answer is valid only for the book it was
 * fetched for, so once the user changes the book, the page shows its figures
 * at the closes until the answer for the new book comes.
 */
export function LivePrices({
  book,
  children,
}: {
  book: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [answered, setAnswered] = useState<{
    book: string;
    live: LiveValuation | null;
  } | null>(null);
  useEffect(() => {
    let busy = false;
    let gone = false;
    const poll = async () => {
      if (busy || document.hidden) return;
      busy = true;
      const answer = await fetchLive();
      busy = false;
      if (gone || answer === undefined) return;
      setAnswered({ book, live: answer });
      if (answer !== null && answer.finalised > 0) router.refresh();
    };
    const onTick = () => {
      void poll();
    };
    onTick();
    const timer = setInterval(onTick, POLL_MS);
    document.addEventListener("visibilitychange", onTick);
    return () => {
      gone = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onTick);
    };
  }, [book, router]);
  return (
    <LiveContext value={answered?.book === book ? answered.live : null}>
      {children}
    </LiveContext>
  );
}

/** Names a close as the basis of a figure: "At the close of 11 Dec". */
export function useCloseLabel(): (close: string) => ReactNode {
  const locale = useLocale();
  const atClose = t({ en: "At the close of {date}", zh: "按 {date} 收盘价" });
  return (close) =>
    unbroken(atClose, "{date}", displayDate(close, locale, "day"));
}

/** The basis of the figures: the close of `close` until the latest prices come, then the phase and the New York time of the newest trade, with its date when that is not today. */
export function useBasisLabel(): (close: string | null) => ReactNode {
  const locale = useLocale();
  const live = useLiveValuation();
  const closeLabel = useCloseLabel();
  const phases = {
    pre: t({ en: "Pre-market · {time} ET", zh: "盘前 · 美东时间 {time}" }),
    regular: t({ en: "Intraday · {time} ET", zh: "盘中 · 美东时间 {time}" }),
    post: t({ en: "After hours · {time} ET", zh: "盘后 · 美东时间 {time}" }),
  };
  const dayAndTime = t({ en: "{date}, {time}", zh: "{date} {time}" });
  return (close) => {
    if (live !== null) {
      const at = new Date(live.at);
      const date = exchangeDate(at, MARKET_TIME_ZONE);
      const time = displayTime(at, locale);
      return unbroken(
        phases[live.phase],
        "{time}",
        date === exchangeDate(new Date(), MARKET_TIME_ZONE)
          ? time
          : dayAndTime
              .replace("{date}", displayDate(date, locale, "day"))
              .replace("{time}", time),
      );
    }
    return close === null ? null : closeLabel(close);
  };
}

function unbroken(template: string, slot: string, value: string): ReactNode {
  const [before, after] = template.split(slot);
  return (
    <>
      {before}
      <span css={styles.unbroken}>{value}</span>
      {after}
    </>
  );
}

const styles = stylex.create({
  unbroken: { whiteSpace: "nowrap" },
});

/** Says, outside the regular session, that the S&P 500 stays at its last close; null while it trades or before the latest prices come. */
export function useBenchmarkStill(): string | null {
  const locale = useLocale();
  const live = useLiveValuation();
  const still = t({
    en: "The S&P 500 does not trade outside trading hours: it stays at the close of {date}.",
    zh: "标普 500 没有盘前盘后交易，停在 {date} 的收盘价。",
  });
  if (live === null || live.benchmarkClose === null) return null;
  return still.replace(
    "{date}",
    displayDate(live.benchmarkClose, locale, "day"),
  );
}

/** The cash's share of the fund's value, at the closes until the latest prices come, then at those prices. */
export function LiveCashWeight({ atClose }: { atClose: number }) {
  const live = useLiveValuation();
  return t({ en: "{pct} of the fund", zh: "占基金 {pct}" }).replace(
    "{pct}",
    formatPercent(live?.cashWeightPct ?? atClose, { digits: 1 }),
  );
}
