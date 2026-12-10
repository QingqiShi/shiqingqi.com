import { ApiError } from "@tuja/auth-ui/api-error";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent } from "react";
import { assistantApi } from "#src/assistant/assistant-api.ts";

const WATCH_MS = 15_000;

/**
 * While `active`, asks every 15 seconds for the trip's version, and refreshes
 * the page when the version differs from the one on the page, so that a change
 * by another member shows. The frame already refreshes the page when the user
 * returns to it.
 */
export function useTripVersionWatch(
  tripId: string,
  shownVersion: string,
  active: boolean,
) {
  const router = useRouter();
  const check = useEffectEvent(async (signal: AbortSignal) => {
    if (document.visibilityState !== "visible" || !navigator.onLine) return;
    const answer = await assistantApi
      .version(tripId, signal)
      .catch((error: unknown) =>
        error instanceof ApiError && error.status === 404 ? "gone" : null,
      );
    if (signal.aborted || answer === null) return;
    if (answer === "gone" || answer.version !== shownVersion) {
      router.refresh();
    }
  });

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const timer = setInterval(() => {
      void check(controller.signal);
    }, WATCH_MS);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [active]);
}
