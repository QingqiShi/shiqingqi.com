import { sessionDate } from "../team-sessions/session-date.ts";
import type { InvestorNoteView } from "./load-investor-notes.ts";

interface DiarySession {
  id: string;
  openedAt: Date;
}

/** A session of a day, null when it is told elsewhere on the page, and the notes that it read. */
interface DiaryEntry<Session> {
  session: Session | null;
  notes: InvestorNoteView[];
}

export interface DiaryDay<Session> {
  /** The New York date. */
  date: string;
  /** Whether the day is in another month than what is above it on the page. */
  startsMonth: boolean;
  entries: DiaryEntry<Session>[];
}

/**
 * The days of the diary, newest first: each day has its sessions, newest
 * first, each with the notes that it read. The page tells `told`, the latest
 * session, above the diary, so the diary has only the notes that it read.
 * `sessions` are newest first and can have `told` among them.
 */
export function diaryDays<Session extends DiarySession>({
  told,
  sessions,
  notes,
}: {
  told: DiarySession;
  sessions: readonly Session[];
  notes: readonly InvestorNoteView[];
}): DiaryDay<Session>[] {
  const readAt = Map.groupBy(notes, (note) => note.deliveredAt);
  const notesOf = (session: DiarySession) =>
    readAt.get(session.openedAt.toISOString()) ?? [];
  const entries: (DiaryEntry<Session> & { date: string })[] = [
    { session: null, notes: notesOf(told), date: sessionDate(told) },
    ...sessions
      .filter(({ id }) => id !== told.id)
      .map((session) => ({
        session,
        notes: notesOf(session),
        date: sessionDate(session),
      })),
  ].filter((entry) => entry.session !== null || entry.notes.length > 0);
  const days: DiaryDay<Session>[] = [];
  let above = sessionDate(told);
  for (const { date, ...entry } of entries) {
    const day = days.at(-1);
    if (day?.date === date) {
      day.entries.push(entry);
      continue;
    }
    days.push({
      date,
      startsMonth: date.slice(0, 7) !== above.slice(0, 7),
      entries: [entry],
    });
    above = date;
  }
  return days;
}
