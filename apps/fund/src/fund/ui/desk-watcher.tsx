"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { z } from "zod";
import type { DeskPage } from "../views/load-desk-stamp.ts";

const POLL_MS = 12_000;

const answerSchema = z.object({ stamp: z.string() });

async function fetchStamp(page: DeskPage): Promise<string | null> {
  const response = await fetch(`/api/desk/stamp?page=${page}`, {
    cache: "no-store",
  }).catch(() => null);
  if (response === null || !response.ok) return null;
  const answer = answerSchema.safeParse(
    await response.json().catch(() => null),
  );
  return answer.success ? answer.data.stamp : null;
}

/** Reloads `page` when its stamp (`loadDeskStamp`) changes. `stamp` is the one that it was rendered with. */
export function DeskWatcher({
  page,
  stamp,
}: {
  page: DeskPage;
  stamp: string;
}) {
  const router = useRouter();
  useEffect(() => {
    let seen = stamp;
    let busy = false;
    const poll = async () => {
      if (busy || document.hidden) return;
      busy = true;
      const now = await fetchStamp(page);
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
  }, [page, stamp, router]);
  return null;
}
