import type { CannedRun } from "./canned-seats.ts";

/** Stops a canned run on purpose, so that the next run resumes it. */
export class CannedStop extends Error {}

/** A number of 0 to 999 that is the same for a seat in every run. */
function seatNumber(seatId: string): number {
  let n = 0;
  for (const char of seatId) n = (n * 31 + char.charCodeAt(0)) % 1000;
  return n;
}

/** How a canned seat waits: for what another does, and between its steps. */
export function cannedWaits(now: () => CannedRun): {
  until: (holds: () => boolean, what: string) => Promise<void>;
  pause: (seatId: string, before: "tool" | "close") => Promise<void>;
} {
  const sleep = async (ms: number) => {
    const until = Date.now() + ms;
    for (;;) {
      if (now().stoppedAt !== undefined) throw new CannedStop("stopped");
      const left = until - Date.now();
      if (left <= 0) return;
      await new Promise((resolve) => setTimeout(resolve, Math.min(left, 25)));
    }
  };

  /** Waits for `holds`; throws when the run stops or it takes too long. */
  const until = async (holds: () => boolean, what: string) => {
    const limit = Date.now() + (now().slow ? 600_000 : 60_000);
    while (!holds()) {
      if (now().stoppedAt !== undefined) throw new CannedStop("stopped");
      if (Date.now() > limit) {
        throw new Error(`A canned seat waited too long for: ${what}.`);
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };

  /** A pause before a tool call or before the closing text. */
  const pause = (seatId: string, before: "tool" | "close") => {
    const n = seatNumber(seatId);
    if (now().slow) {
      return sleep(before === "tool" ? 1000 + (n % 2000) : 2500 + (n % 2500));
    }
    return sleep(before === "tool" ? 5 + (n % 20) : 20 + (n % 30));
  };

  return { until, pause };
}
