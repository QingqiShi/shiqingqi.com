import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { RunnerToolName } from "#src/fund/runner/runner-tool-inputs.ts";
import { writeAtomically } from "#src/research/research-file.ts";
import type { OperationsRun } from "./operations-log.ts";
import type { TeamFolders } from "./team-folders.ts";
import { EVERYONE, onRecordFile, PLATFORM_SPEAKER } from "./unheard.ts";

/** What the records read the platform with: `PlatformClient` or a test's stand-in. */
export interface RecordsPlatform {
  meetingId: string | undefined;
  must: (
    tool: RunnerToolName,
    input: unknown,
    seatId: string,
  ) => Promise<unknown>;
}

const meetingSchema = z.object({
  id: z.string(),
  key: z.string(),
  date: z.string(),
  status: z.string(),
  minutes: z.string().nullable(),
});
const meetingsSchema = z.object({ meetings: z.array(meetingSchema) });
const recordSchema = z.object({
  meeting: meetingSchema,
  entries: z.array(
    z.object({
      position: z.number(),
      seat: z.string(),
      kind: z.string(),
      toSeats: z.array(z.string()),
      toEveryone: z.boolean(),
      body: z.string(),
    }),
  ),
});
type Entry = z.infer<typeof recordSchema>["entries"][number];
export type MeetingRecord = z.infer<typeof recordSchema>;

const operationsSchema = z.object({ runs: z.array(z.unknown()) });

/**
 * The way `meetingRecord` writes a file. A closed session's file is written
 * again only when this changes, so raise it with any change to what that
 * function, `entryHeading` or `onRecordFile` puts in the file.
 */
const RECORD_FILE_FORMAT = 1;

/**
 * The record file of each closed session that the host wrote into this team
 * folder, by the session's id: its name, the sha256 of the file as written,
 * and the name its headings gave each seat.
 */
const writtenSchema = z.object({
  format: z.literal(RECORD_FILE_FORMAT),
  sessions: z.record(
    z.string(),
    z.object({
      key: z.string(),
      sha256: z.string(),
      names: z.record(z.string(), z.string()),
    }),
  ),
});
type Written = z.infer<typeof writtenSchema>["sessions"];

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

const PLATFORM_ENTRY: Record<string, string> = {
  opened: "Work began",
  resumed: "Work carried on",
  interrupted: "Interrupted",
  abandoned: "Abandoned",
  closed: "Ended",
};

/**
 * The heading of an entry: `## 3. Portfolio Manager → everyone` for what
 * was said at the meeting; older records also have `## 4. Health Care
 * Analyst (reply to Portfolio Manager)` and `## 5. Portfolio Manager`. The
 * number counts the entries of the file, so that it does not show how many
 * entries the file leaves out.
 */
function entryHeading(
  entry: Entry,
  index: number,
  nameOf: (seatId: string) => string,
): string {
  const number = `${String(index + 1)}.`;
  if (entry.seat === PLATFORM_SPEAKER && entry.kind === "unsolved") {
    return `## ${number} Could not work when work stopped: ${entry.toSeats.map(nameOf).join(", ")}`;
  }
  if (entry.seat === PLATFORM_SPEAKER) {
    return `## ${number} ${PLATFORM_ENTRY[entry.kind] ?? entry.kind}`;
  }
  const speaker = nameOf(entry.seat);
  if (entry.toEveryone) return `## ${number} ${speaker} → ${EVERYONE}`;
  if (entry.kind === "reply") {
    return `## ${number} ${speaker} (reply to ${entry.toSeats.map(nameOf).join(", ")})`;
  }
  if (entry.toSeats.length > 0) {
    return `## ${number} ${speaker} → ${entry.toSeats.map(nameOf).join(", ")}`;
  }
  return `## ${number} ${speaker}`;
}

/**
 * The record of one session as a Markdown file that every seat can read:
 * the minutes, if any, then the platform's entries and what was said at its
 * meetings, in order. Messages, reports, working notes and raised hands
 * stay out.
 */
export function meetingRecord(
  { meeting, entries }: MeetingRecord,
  nameOf: (seatId: string) => string,
): string {
  return [
    `# ${meeting.key} (${meeting.status})`,
    "",
    ...(meeting.minutes === null ? [] : [meeting.minutes, ""]),
    ...entries
      .filter(onRecordFile)
      .flatMap((entry, index) => [
        entryHeading(entry, index, nameOf),
        "",
        entry.body,
        "",
      ]),
  ].join("\n");
}

/**
 * The `records/` folder: what the platform holds of the sessions, the
 * orders, the trade log and the corrections, and the
 * operations log of each session, for the seats to read. Only the host
 * writes it.
 */
export class Records {
  readonly #platform: RecordsPlatform;
  readonly #folders: TeamFolders;
  readonly #seatId: string;
  readonly #nameOf: (seatId: string) => string;
  readonly #log: (line: string) => void;
  /** The writes of `records/`, one at a time, so that no older state is written last. */
  #chain: Promise<void> = Promise.resolve();
  /** For each kind of write, the one queued and not started yet. */
  readonly #queued = new Map<string, Promise<void>>();
  /** The entries of this session's record file read so far, and the position of the last entry read. */
  #held: { meetingId: string; entries: Entry[]; last: number } | undefined;

  /** `seatId` is the seat that the reads are made as; `nameOf` gives the names the seats see. */
  constructor(
    platform: RecordsPlatform,
    folders: TeamFolders,
    seatId: string,
    nameOf: (seatId: string) => string,
    log: (line: string) => void,
  ) {
    this.#platform = platform;
    this.#folders = folders;
    this.#seatId = seatId;
    this.#nameOf = nameOf;
    this.#log = log;
  }

  async #write(relative: string, body: string): Promise<void> {
    await writeAtomically(
      path.join(this.#folders.records, relative),
      body,
      new Date(),
    );
  }

  async #json(file: string, tool: RunnerToolName, input: unknown) {
    const body = await this.#platform.must(tool, input, this.#seatId);
    await this.#write(file, `${JSON.stringify(body, null, 2)}\n`);
  }

  /** Where the host notes the record files of closed sessions that it wrote; no seat reads it. */
  get #writtenFile(): string {
    return path.join(this.#folders.seats, "records-written.json");
  }

  async #readWritten(): Promise<Written> {
    try {
      return writtenSchema.parse(
        JSON.parse(await readFile(this.#writtenFile, "utf8")),
      ).sessions;
    } catch {
      return {};
    }
  }

  /** True when the closed session's file is on disk as the host wrote it, with the names that its headings would give now. */
  async #stillWritten(
    meeting: { id: string; key: string },
    written: Written,
  ): Promise<boolean> {
    const noted = Object.hasOwn(written, meeting.id)
      ? written[meeting.id]
      : undefined;
    if (noted?.key !== meeting.key) return false;
    for (const [id, name] of Object.entries(noted.names)) {
      if (this.#nameOf(id) !== name) return false;
    }
    try {
      const body = await readFile(
        path.join(this.#folders.records, "meetings", `${meeting.key}.md`),
        "utf8",
      );
      return sha256(body) === noted.sha256;
    } catch {
      return false;
    }
  }

  /**
   * Writes a session's record file. This session's record is read in full
   * once, and from then on only the entries after the last one read.
   * `written` gets the file when the session is closed.
   */
  async #meeting(meetingId: string, written?: Written): Promise<void> {
    const held = this.#held?.meetingId === meetingId ? this.#held : undefined;
    const record = recordSchema.parse(
      await this.#platform.must(
        "read_record",
        held === undefined ? { meetingId } : { meetingId, after: held.last },
        this.#seatId,
      ),
    );
    const entries = [
      ...(held?.entries ?? []),
      ...record.entries.filter(onRecordFile),
    ];
    if (meetingId === this.#platform.meetingId) {
      this.#held = {
        meetingId,
        entries,
        last: record.entries.at(-1)?.position ?? held?.last ?? 0,
      };
    }
    const body = meetingRecord(
      { meeting: record.meeting, entries },
      this.#nameOf,
    );
    await this.#write(path.join("meetings", `${record.meeting.key}.md`), body);
    if (written === undefined || record.meeting.status !== "closed") return;
    const names: Record<string, string> = {};
    for (const entry of entries) {
      for (const id of [entry.seat, ...entry.toSeats]) {
        names[id] = this.#nameOf(id);
      }
    }
    written[meetingId] = {
      key: record.meeting.key,
      sha256: sha256(body),
      names,
    };
  }

  /**
   * Writes every record again from the platform. A closed session's record
   * no longer changes, so its file is not read again while it is on disk as
   * the host wrote it. Gives the number of sessions.
   */
  async rebuild(): Promise<number> {
    const { meetings } = meetingsSchema.parse(
      await this.#platform.must("list_meetings", {}, this.#seatId),
    );
    const before = await this.#readWritten();
    const written: Written = {};
    for (const meeting of meetings) {
      if (
        meeting.status === "closed" &&
        meeting.id !== this.#platform.meetingId &&
        (await this.#stillWritten(meeting, before))
      ) {
        written[meeting.id] = before[meeting.id];
        continue;
      }
      await this.#meeting(meeting.id, written);
    }
    await writeAtomically(
      this.#writtenFile,
      `${JSON.stringify({ format: RECORD_FILE_FORMAT, sessions: written }, null, 1)}\n`,
      new Date(),
    );
    await this.#json("orders.json", "get_orders", {});
    await this.#json("trade-log.json", "get_trade_log", {});
    await this.#json("corrections.json", "list_corrections", {});
    return meetings.length;
  }

  /**
   * Runs `work` after the writes before it. A write of `key` that is queued
   * and has not started yet is shared: it reads the platform when it
   * starts, so it writes the newest state.
   */
  #latest(key: string, work: () => Promise<void>): Promise<void> {
    const queued = this.#queued.get(key);
    if (queued !== undefined) return queued;
    const run = this.#chain.then(() => {
      this.#queued.delete(key);
      return work();
    });
    this.#queued.set(key, run);
    this.#chain = run.catch(() => {});
    return run;
  }

  /** Writes every record again after the session ended or stopped. It never throws. */
  meetingEnded(): Promise<void> {
    return this.#latest("all", () =>
      this.#keep("the records", async () => {
        await this.rebuild();
      }),
    );
  }

  async #keep(what: string, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.#log(
        `   (${what} in records/ could not be written: ${error instanceof Error ? error.message : String(error)})`,
      );
    }
  }

  /** Writes this session's record again. It never throws. */
  meetingChanged(): Promise<void> {
    const meetingId = this.#platform.meetingId;
    if (meetingId === undefined) return Promise.resolve();
    return this.#latest("meeting", () =>
      this.#keep("this session's record", () => this.#meeting(meetingId)),
    );
  }

  /**
   * Adds the entry of one run to `operations/<key>.json`, after the runs
   * of that session before it. It never throws.
   */
  addOperationsRun(key: string, run: OperationsRun): Promise<void> {
    const file = path.join("operations", `${key}.json`);
    const append = this.#chain.then(() =>
      this.#keep(file, async () => {
        let runs: unknown[] = [];
        try {
          runs = operationsSchema.parse(
            JSON.parse(
              await readFile(path.join(this.#folders.records, file), "utf8"),
            ),
          ).runs;
        } catch (error) {
          if (!(
            error instanceof Error &&
            "code" in error &&
            error.code === "ENOENT"
          )) {
            throw error;
          }
        }
        await this.#write(
          file,
          `${JSON.stringify({ session: key, runs: [...runs, run] }, null, 2)}\n`,
        );
      }),
    );
    this.#chain = append;
    return append;
  }

  /** Writes the orders and this session's record again. It never throws. */
  async ordersChanged(): Promise<void> {
    await this.#latest("orders", () =>
      this.#keep("orders.json", () =>
        this.#json("orders.json", "get_orders", {}),
      ),
    );
    await this.meetingChanged();
  }
}
