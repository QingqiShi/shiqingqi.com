"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { useRouter } from "next/navigation";
import {
  createContext,
  use,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { z } from "zod";
import { exchangeDate } from "../market/exchange-date.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { LiveValuation } from "../views/load-live-valuation.ts";
import { displayDate } from "./display-date.ts";
import { formatPercent } from "./format-percent.ts";
import {
  keptValuation,
  liveValuationSchema,
  valuationFor,
} from "./kept-valuation.ts";
import { displayTime } from "./session-label.ts";

const POLL_MS = 60_000;
/** A trade this recent is the price now, so it needs no time. */
const FRESH_MS = 10 * 60_000;

const answerSchema = z.object({ live: liveValuationSchema.nullable() });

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

/** The fund at the latest prices that this device has (`LivePrices`); null when it has none for the page. */
export function useLiveValuation(): LiveValuation | null {
  return use(LiveContext);
}

/**
 * Gives the page under it the fund at the latest prices. It shows at once the
 * prices that this device kept from the last fetch, and it fetches them
 * again each minute while the page is in view. When the read stored a final close,
 * it reloads the page, so that the closes and the line include it. `book` is
 * the page's `bookStamp`: an answer is valid only for the book it was
 * fetched for, so once the user changes the book, the page shows its figures
 * at the closes until the answer for the new book comes. `newestClose` is
 * the page's own, so that prices kept from before that close do not show.
 */
export function LivePrices({
  book,
  newestClose,
  children,
}: {
  book: string;
  newestClose: string | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const kept = useSyncExternalStore(
    keptValuation.subscribe,
    keptValuation.get,
    () => null,
  );
  useEffect(() => {
    const stored = keptValuation.get();
    const showsStored = valuationFor(stored, { book, newestClose }) !== null;
    let due = stored !== null && showsStored ? stored.fetchedAt + POLL_MS : 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let busy = false;
    let gone = false;
    const poll = async () => {
      clearTimeout(timer);
      if (busy || document.hidden) return;
      const wait = Math.min(due - Date.now(), POLL_MS);
      if (wait > 0) {
        timer = setTimeout(onTick, wait);
        return;
      }
      busy = true;
      const answer = await fetchLive();
      busy = false;
      if (gone) return;
      due = Date.now() + POLL_MS;
      timer = setTimeout(onTick, POLL_MS);
      if (answer === undefined) return;
      keptValuation.set(
        answer === null ? null : { book, fetchedAt: Date.now(), live: answer },
      );
      if (answer !== null && answer.finalised > 0) router.refresh();
    };
    const onTick = () => {
      void poll();
    };
    onTick();
    document.addEventListener("visibilitychange", onTick);
    return () => {
      gone = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onTick);
    };
  }, [book, newestClose, router]);
  return (
    <LiveContext value={valuationFor(kept, { book, newestClose })}>
      {children}
    </LiveContext>
  );
}

/** Names a close as the basis of a figure: "At the close of 11 Dec". */
export function useCloseLabel(): (close: string) => ReactNode {
  const locale = useLocale();
  const atClose = t({ en: "At the close of {date}", zh: "按 {date}收盘价" });
  return (close) =>
    unbroken(atClose, "{date}", displayDate(close, locale, "day"));
}

/** How fresh the figures are: the close of `close` until the latest prices come, then the day and the New York time of the newest trade, or no time at all while the market is open. */
export function useBasisLabel(): (close: string | null) => ReactNode {
  const locale = useLocale();
  const live = useLiveValuation();
  const closeLabel = useCloseLabel();
  const phases = {
    pre: t({ en: "Pre-market price, {at} ET", zh: "盘前价，美东 {at}" }),
    regular: t({ en: "Live price, {at} ET", zh: "盘中价，美东 {at}" }),
    post: t({ en: "After-hours price, {at} ET", zh: "盘后价，美东 {at}" }),
  };
  const liveNow = t({ en: "Live price", zh: "盘中价" });
  return (close) => {
    if (live !== null) {
      const at = new Date(live.at);
      if (live.phase === "regular" && Date.now() - at.getTime() < FRESH_MS) {
        return liveNow;
      }
      const day = displayDate(
        exchangeDate(at, MARKET_TIME_ZONE),
        locale,
        "day",
      );
      return unbroken(
        phases[live.phase],
        "{at}",
        `${day} ${displayTime(at, locale)}`,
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
    zh: "标普 500 没有盘前盘后交易，停在 {date}的收盘价。",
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
