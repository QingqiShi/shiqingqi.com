import { z } from "zod";
import type { LiveValuation } from "../views/load-live-valuation.ts";

export const liveValuationSchema = z.object({
  phase: z.enum(["pre", "regular", "post"]),
  at: z.string(),
  nav: z.number(),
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
      priceDate: z.string().nullable(),
      value: z.number(),
      weightPct: z.number(),
      pnl: z.number(),
      pnlPct: z.number(),
    }),
  ),
  newestClose: z.string().nullable(),
  finalised: z.number(),
}) satisfies z.ZodType<LiveValuation>;

const keptSchema = z.object({
  book: z.string(),
  /** When it was fetched, in milliseconds since the epoch. */
  fetchedAt: z.number(),
  live: liveValuationSchema,
});

/** A valuation at the latest prices, with the `bookStamp` of the page that fetched it. */
export type KeptValuation = z.infer<typeof keptSchema>;

const STORAGE_KEY = "fund:live-valuation";

const listeners = new Set<() => void>();

/** Undefined until the device's storage has been read. */
let kept: KeptValuation | null | undefined;

function readStored(): KeptValuation | null {
  try {
    const stored: unknown = JSON.parse(
      window.localStorage.getItem(STORAGE_KEY) ?? "null",
    );
    return keptSchema.safeParse(stored).data ?? null;
  } catch {
    return null;
  }
}

/** The last valuation at the latest prices that this device fetched. It outlives the page and the app, so that the next page to open shows it at once. */
export const keptValuation = {
  get: (): KeptValuation | null => {
    if (kept === undefined) kept = readStored();
    return kept;
  },

  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  /** Replaces the kept valuation. Null clears it. */
  set: (next: KeptValuation | null): void => {
    kept = next;
    try {
      if (next === null) window.localStorage.removeItem(STORAGE_KEY);
      else window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Without storage, it is kept until the app is closed.
    }
    for (const listener of listeners) listener();
  },
};

/**
 * The kept valuation, when it is right for a page with the book `book` and
 * closes up to `newestClose`; otherwise null. A valuation read before the
 * page's newest close became final is older than the page's own figures.
 */
export function valuationFor(
  valuation: KeptValuation | null,
  { book, newestClose }: { book: string; newestClose: string | null },
): LiveValuation | null {
  if (valuation?.book !== book) return null;
  const { live } = valuation;
  return newestClose === null ||
    (live.newestClose !== null && live.newestClose >= newestClose)
    ? live
    : null;
}
