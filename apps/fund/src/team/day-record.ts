import { z } from "zod";
import { EMPTY_BODY } from "#src/fund/record/empty-body.ts";
import type { PlatformClient } from "./platform-client.ts";
import type { RecordLine, SpokenKind } from "./unheard.ts";

const recordSchema = z.object({
  meeting: z.object({ id: z.string(), key: z.string() }),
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
const addedSchema = z.object({ position: z.number() });

/** The session's record as this run knows it, in position order. */
export class DayRecord {
  readonly #platform: PlatformClient;
  #lines: RecordLine[] = [];
  #appending: Promise<unknown> = Promise.resolve();

  constructor(platform: PlatformClient) {
    this.#platform = platform;
  }

  get lines(): readonly RecordLine[] {
    return this.#lines;
  }

  /** Reads the record of the open session; gives its key (`sessionKeys`). */
  async read(asSeat: string): Promise<string> {
    const read = recordSchema.parse(
      await this.#platform.must("read_record", {}, asSeat),
    );
    this.#lines = read.entries;
    return read.meeting.key;
  }

  /**
   * Adds an entry. Entries are added one at a time, so the record and this
   * list keep the same order; `then` runs as soon as the entry is in the
   * list, before the next one is added.
   */
  add<T>(
    seatId: string,
    kind: SpokenKind,
    body: string,
    {
      toSeats,
      toEveryone,
    }: { toSeats: readonly string[]; toEveryone: boolean },
    then: (line: RecordLine) => T,
  ): Promise<T> {
    const platform = this.#platform;
    const add = this.#appending.then(async () => {
      // A blank report is never written: its turn writes a note instead.
      const text =
        body.trim() === "" && kind !== "report" ? EMPTY_BODY[kind] : body;
      let position = (this.#lines.at(-1)?.position ?? 0) + 1;
      if (platform.meetingId !== undefined) {
        position = addedSchema.parse(
          await platform.must(
            "add_to_record",
            { kind, body: text, toSeats, toEveryone },
            seatId,
          ),
        ).position;
      }
      const line: RecordLine = {
        position,
        seat: seatId,
        kind,
        toSeats: [...toSeats],
        toEveryone,
        body: text,
      };
      this.#lines.push(line);
      return then(line);
    });
    this.#appending = add.catch(() => {});
    return add;
  }
}
