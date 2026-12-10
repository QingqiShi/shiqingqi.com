"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { assistantFetch } from "../http/assistant-fetch.ts";
import { refreshAfterSave } from "../shell/refresh-after-save.ts";

/**
 * Marks a report seen once the user can see it. It runs only in the browser,
 * never in the server's render, because a prefetch must not count as seen. A
 * failed request changes nothing: the report shows again on the next visit.
 */
export function MarkReportSeen({ reportId }: { reportId: string }) {
  const router = useRouter();
  const saveRef = useRef<Promise<unknown> | null>(null);

  // The router caches this page with the report in it, but `/` must show today
  // once the user leaves. Refreshing while the user reads would replace the
  // report, so the cleanup refreshes only when the path has changed. On the
  // same path, only a refresh unmounts this component, so it needs no second
  // refresh.
  useEffect(() => {
    const path = window.location.pathname;
    return () => {
      if (saveRef.current === null || window.location.pathname === path) return;
      refreshAfterSave(saveRef.current, () => {
        router.refresh();
      });
    };
  }, [router]);

  useEffect(() => {
    function send() {
      if (saveRef.current !== null || document.visibilityState !== "visible") {
        return;
      }
      saveRef.current = assistantFetch(`/api/reports/${reportId}/seen`, {
        method: "POST",
        keepalive: true,
      }).catch(() => undefined);
    }
    send();
    document.addEventListener("visibilitychange", send);
    return () => {
      document.removeEventListener("visibilitychange", send);
    };
  }, [reportId]);

  return null;
}
