import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import {
  transcriptEntry,
  type TranscriptEntry,
} from "../runner/transcript-entry.ts";

const POLL_MS = 4_000;

const pageSchema = z.object({
  entries: z.array(transcriptEntry),
  cursor: z.string().nullable(),
  more: z.boolean(),
  open: z.boolean(),
});

export interface SeatTranscript {
  entries: readonly TranscriptEntry[];
  /** `loading` until the first page, `ready` after, `unavailable` on a server that keeps no transcripts, `failed` when the last read failed. */
  status: "loading" | "ready" | "unavailable" | "failed";
}

const LOADING: SeatTranscript = { entries: [], status: "loading" };

async function fetchPage(
  meetingId: string,
  seat: string,
  cursor: string | null,
): Promise<z.infer<typeof pageSchema> | "unavailable" | null> {
  const query = new URLSearchParams({ seat });
  if (cursor !== null) query.set("after", cursor);
  const response = await fetch(
    `/api/meetings/${meetingId}/transcript?${query.toString()}`,
    { cache: "no-store" },
  ).catch(() => null);
  if (response?.status === 503) return "unavailable";
  if (response === null || !response.ok) return null;
  const page = pageSchema.safeParse(await response.json().catch(() => null));
  return page.success ? page.data : null;
}

/**
 * The transcript of `seat` in a session, while it is asked for (`seat` is
 * not null): every page there is, then a new read every few seconds while
 * the session runs. What each seat's read gave is kept, so that a seat
 * opened again goes on from where its read stopped.
 */
export function useTranscript(
  meetingId: string,
  seat: string | null,
): SeatTranscript {
  const [kept, setKept] = useState<ReadonlyMap<string, SeatTranscript>>(
    () => new Map(),
  );
  const progressRef = useRef(
    new Map<string, { cursor: string | null; done: boolean }>(),
  );

  useEffect(() => {
    if (seat === null) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = (change: (before: SeatTranscript) => SeatTranscript) => {
      setKept((current) =>
        new Map(current).set(seat, change(current.get(seat) ?? LOADING)),
      );
    };
    const read = async () => {
      const known = progressRef.current.get(seat) ?? {
        cursor: null,
        done: false,
      };
      if (known.done) return;
      const page = await fetchPage(meetingId, seat, known.cursor);
      if (stopped) return;
      if (page === "unavailable") {
        progressRef.current.set(seat, { ...known, done: true });
        update((before) => ({ ...before, status: "unavailable" }));
        return;
      }
      if (page === null) {
        update((before) => ({ ...before, status: "failed" }));
        timer = setTimeout(() => void read(), POLL_MS);
        return;
      }
      progressRef.current.set(seat, {
        cursor: page.cursor,
        done: !page.more && !page.open,
      });
      update((before) => ({
        entries:
          page.entries.length === 0
            ? before.entries
            : [...before.entries, ...page.entries],
        status: "ready",
      }));
      if (page.more) void read();
      else if (page.open) timer = setTimeout(() => void read(), POLL_MS);
    };
    void read();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [meetingId, seat]);

  return seat === null ? LOADING : (kept.get(seat) ?? LOADING);
}
