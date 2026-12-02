"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { z } from "zod";

const POLL_MS = 12_000;

const answerSchema = z.object({ stamp: z.string() });

async function fetchStamp(): Promise<string | null> {
  const response = await fetch("/api/desk/stamp", { cache: "no-store" }).catch(
    () => null,
  );
  if (response === null || !response.ok) return null;
  const answer = answerSchema.safeParse(
    await response.json().catch(() => null),
  );
  return answer.success ? answer.data.stamp : null;
}

/**
 * Loads the page again when the Desk's stamp changes: a session begins,
 * carries on or ends, or an order of the latest session changes. `stamp` is
 * the one that the page was rendered with.
 */
export function DeskWatcher({ stamp }: { stamp: string }) {
  const router = useRouter();
  useEffect(() => {
    let seen = stamp;
    let busy = false;
    const poll = async () => {
      if (busy || document.hidden) return;
      busy = true;
      const now = await fetchStamp();
      busy = false;
      if (now === null || now === seen) return;
      seen = now;
      router.refresh();
    };
    const onTick = () => {
      void poll();
    };
    const timer = setInterval(onTick, POLL_MS);
    document.addEventListener("visibilitychange", onTick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onTick);
    };
  }, [stamp, router]);
  return null;
}
