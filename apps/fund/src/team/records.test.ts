import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { meetingRecord, Records, type MeetingRecord } from "./records.ts";
import { teamFolders, type TeamFolders } from "./team-folders.ts";

type Meeting = MeetingRecord["meeting"];
type Entry = MeetingRecord["entries"][number];

const readInput = z.object({
  meetingId: z.string(),
  after: z.number().optional(),
});

/** The platform's sessions and records in memory, noting each read of a record. */
class Platform {
  meetingId: string | undefined;
  readonly meetings: Meeting[] = [];
  readonly entries = new Map<string, Entry[]>();
  readonly reads: z.infer<typeof readInput>[] = [];

  add(meetingId: string, entry: Omit<Entry, "position">): void {
    const entries = this.entries.get(meetingId) ?? [];
    entries.push({ ...entry, position: entries.length + 1 });
    this.entries.set(meetingId, entries);
  }

  record(meetingId: string): MeetingRecord {
    const meeting = this.meetings.find(({ id }) => id === meetingId);
    if (meeting === undefined) throw new Error(`No session ${meetingId}.`);
    return { meeting, entries: this.entries.get(meetingId) ?? [] };
  }

  must = (tool: string, input: unknown): Promise<unknown> => {
    if (tool === "list_meetings") {
      return Promise.resolve({ meetings: this.meetings });
    }
    if (tool === "read_record") {
      const read = readInput.parse(input);
      this.reads.push(read);
      const { meeting, entries } = this.record(read.meetingId);
      return Promise.resolve({
        meeting,
        entries: entries.filter(({ position }) => position > (read.after ?? 0)),
      });
    }
    return Promise.resolve({});
  };
}

const NAMES: Record<string, string> = {
  pm: "Portfolio Manager",
  risk: "Risk Officer",
};
const nameOf = (id: string) => NAMES[id] ?? id;

let folders: TeamFolders;
let platform: Platform;

beforeEach(async () => {
  folders = teamFolders({
    FUND_TEAM_DIR: await mkdtemp(path.join(tmpdir(), "fund-records-")),
  });
  platform = new Platform();
});

afterEach(async () => {
  await rm(folders.root, { recursive: true, force: true });
});

function records(): Records {
  return new Records(platform, folders, "pm", nameOf, () => {});
}

function fileOf(key: string): Promise<string> {
  return readFile(path.join(folders.records, "meetings", `${key}.md`), "utf8");
}

function session(id: string, key: string, status: string): Meeting {
  const meeting = { id, key, date: key.slice(0, 10), status, minutes: null };
  platform.meetings.push(meeting);
  return meeting;
}

const said = (seat: string, body: string) => ({
  seat,
  kind: "said",
  toSeats: [],
  toEveryone: true,
  body,
});
const message = (seat: string, to: string, body: string) => ({
  seat,
  kind: "message",
  toSeats: [to],
  toEveryone: false,
  body,
});

describe("the record file of the running session", () => {
  it("is the file a full read writes, while each write asks only for the entries after those already read", async () => {
    session("today", "2026-12-04", "open");
    platform.meetingId = "today";
    platform.add("today", {
      seat: "platform",
      kind: "opened",
      toSeats: [],
      toEveryone: false,
      body: "Work began.",
    });
    const kept = records();
    await kept.rebuild();
    const added = [
      message("pm", "risk", "Look at AAPL."),
      said("pm", "Let us begin."),
      message("risk", "pm", "Done."),
      said("risk", "I approve."),
      { ...said("pm", "Ended."), kind: "note", toEveryone: false },
    ];
    for (const entry of added) {
      platform.add("today", entry);
      await kept.meetingChanged();
      expect(await fileOf("2026-12-04")).toBe(
        meetingRecord(platform.record("today"), nameOf),
      );
    }
    expect(platform.reads).toEqual([
      { meetingId: "today" },
      ...added.map((_, index) => ({ meetingId: "today", after: index + 1 })),
    ]);
  });
});

describe("the record files at a start", () => {
  it("reads a closed session again only when its file is not as the host wrote it", async () => {
    session("earlier", "2026-12-03", "closed");
    platform.add("earlier", said("pm", "Yesterday."));
    session("today", "2026-12-04", "open");
    platform.meetingId = "today";
    const readsOfEarlier = () =>
      platform.reads.filter(({ meetingId }) => meetingId !== "today").length;

    await records().rebuild();
    expect(readsOfEarlier()).toBe(1);
    await records().rebuild();
    expect(readsOfEarlier()).toBe(1);

    await rm(path.join(folders.records, "meetings", "2026-12-03.md"));
    await records().rebuild();
    expect(readsOfEarlier()).toBe(2);
    expect(await fileOf("2026-12-03")).toBe(
      meetingRecord(platform.record("earlier"), nameOf),
    );

    platform.meetings.splice(0, 1);
    session("other-database", "2026-12-03", "closed");
    platform.add("other-database", said("pm", "Another fund's day."));
    await records().rebuild();
    expect(readsOfEarlier()).toBe(3);
    expect(await fileOf("2026-12-03")).toBe(
      meetingRecord(platform.record("other-database"), nameOf),
    );
  });
});
