import { open } from "node:fs/promises";
import {
  TRANSCRIPT_VERSION,
  type PromptPart,
  type TranscriptEntry,
} from "#src/fund/runner/transcript-entry.ts";
import { cleanEntry, normalizeLine } from "./normalize-line.ts";
import {
  SegmentWriter,
  type Outcome,
  type SegmentRequest,
} from "./segment-writer.ts";
import type { ServerAnswer } from "./server-client.ts";

const TICK_MS = 15_000;
const FIRST_PAUSE_MS = 5_000;
const LONGEST_PAUSE_MS = 60_000;
const CLOSE_MS = 5_000;

/** One write of an agent session's transcript stream, as the tool `write_transcript_segment` takes it. */
export type TranscriptSegment = SegmentRequest<TranscriptEntry> & {
  v: typeof TRANSCRIPT_VERSION;
  /** The sub-agent whose transcript it is; none for the agent's own. */
  subagent?: string;
  agentSessionId: string;
};

/** A sub-agent of an agent session. */
export interface WatchedSubagent {
  /** The id of the call of the Agent tool that started it. */
  id: string;
  /** The agent session that started it. */
  startedBy: string;
}

export interface TranscriptReporterOptions {
  /** Sends one write of the agent's transcript stream, with its own time limit. It may reject. */
  send: (agentId: string, segment: TranscriptSegment) => Promise<ServerAnswer>;
  /** The path of the transcript file of the agent session, or of the sub-agent's task, or undefined until the agent process has created it. */
  fileOf: (
    agentSessionId: string,
    subagent?: WatchedSubagent,
  ) => string | undefined;
  /** Removes the runner's secrets from a text. */
  clean: (text: string) => string;
  log: (line: string) => void;
  /** How often it checks for new lines. Defaults to `TICK_MS`. */
  tickMs?: number;
  /** How long `close` may spend sending what is left. Defaults to `CLOSE_MS`. */
  closeMs?: number;
  /** Transforms each entry after `clean`, for example a dev tool that shifts its times. */
  mapEntry?: (entry: TranscriptEntry) => TranscriptEntry;
  /** About the most bytes of entries in one segment; defaults to `SEGMENT_BYTES`. */
  segmentBytes?: number;
}

interface Watched {
  agentId: string;
  agentSessionId: string;
  subagent: WatchedSubagent | undefined;
  file: string | undefined;
  /** The number of bytes of the file already given to the writer, or skipped. */
  offset: number;
  /** The number of lines in those bytes. */
  line: number;
  /** Lines before this one are in segments that an earlier runner process wrote. */
  skipBefore: number;
  writer: SegmentWriter<TranscriptEntry>;
  /** True once the server denied this stream to this runner process. */
  stopped: boolean;
  sending: Promise<void> | undefined;
}

/**
 * Sends the transcripts of a runner process's agent sessions, and of the
 * sub-agents that they started, to the server, so that the site can show what
 * each agent read, thought and did. Each
 * agent session's transcript is a segmented stream (`streams/segment-name.ts`)
 * whose lines are the lines of its transcript file. About every 15 s, and
 * when a turn's attempt ends, the reporter reads the file's new complete
 * lines and writes the stream's last segment again with them. It seals a
 * segment once it holds about `SEGMENT_BYTES` of entries, and seals the last
 * one when it closes.
 *
 * Another runner process may have written the start of the stream, so the
 * reporter first asks the server for the stream's last segment and starts a
 * new segment after it.
 *
 * The runner process never waits for the reporter and never fails because
 * of it. When the server cannot take a write now, the reporter sends it
 * later; the lines stay in the file meanwhile. When the server denies a
 * write, the reporter drops the entries that it added since the server last
 * accepted that segment. When the server takes no transcripts, the reporter
 * sends no more. Its timer does not keep the process alive.
 */
export class TranscriptReporter {
  readonly #options: TranscriptReporterOptions;
  readonly #timer: NodeJS.Timeout;
  readonly #watched = new Map<string, Watched>();
  /** For each agent, the parts of each message the runner composed, keyed by the message text. */
  readonly #composed = new Map<string, Map<string, readonly PromptPart[]>>();
  #off = false;
  #closing: Promise<void> | undefined;
  #notBefore = 0;
  #pause = FIRST_PAUSE_MS;

  constructor(options: TranscriptReporterOptions) {
    this.#options = options;
    this.#timer = setInterval(() => {
      this.#tick();
    }, options.tickMs ?? TICK_MS);
    this.#timer.unref();
  }

  /** Starts watching the transcript that the agent's agent session `agentSessionId` writes. For a sub-agent of the agent, `agentSessionId` is the id of the sub-agent's task. */
  watch(
    agentId: string,
    agentSessionId: string,
    subagent?: WatchedSubagent,
  ): void {
    if (this.#off || this.#watched.has(agentSessionId)) return;
    const { send, log, segmentBytes } = this.#options;
    this.#watched.set(agentSessionId, {
      agentId,
      agentSessionId,
      subagent,
      file: undefined,
      offset: 0,
      line: 0,
      skipBefore: 0,
      writer: new SegmentWriter({
        send: (segment) =>
          send(agentId, {
            v: TRANSCRIPT_VERSION,
            ...(subagent === undefined ? {} : { subagent: subagent.id }),
            agentSessionId,
            ...segment,
          }),
        sizeOf: (entry) => Buffer.byteLength(JSON.stringify(entry)),
        denied: (status) => {
          log(
            `   (the site denied a write of the transcript of ${subagent === undefined ? agentId : `a sub-agent of ${agentId}`}, answer ${String(status)}: it will show that transcript with a gap)`,
          );
        },
        segmentBytes,
      }),
      stopped: false,
      sending: undefined,
    });
  }

  /** Records that the runner sent the agent `text`, which it composed from `parts`. */
  composed(agentId: string, text: string, parts: readonly PromptPart[]): void {
    if (this.#off) return;
    const texts =
      this.#composed.get(agentId) ?? new Map<string, readonly PromptPart[]>();
    texts.set(text, parts);
    this.#composed.set(agentId, texts);
  }

  /** Sends the new lines of the agent session's transcript soon, for example at the end of a turn. */
  nudge(agentSessionId: string): void {
    const watched = this.#watched.get(agentSessionId);
    if (watched === undefined || Date.now() < this.#notBefore) return;
    void this.#pump(watched);
  }

  /** Sends what is new and seals each transcript's last segment, for at most `CLOSE_MS`, then stops reporting. A second call waits for the first. */
  close(): Promise<void> {
    this.#closing ??= this.#close();
    return this.#closing;
  }

  async #close(): Promise<void> {
    clearInterval(this.#timer);
    if (this.#off) return;
    const flush = async (watched: Watched) => {
      await watched.sending;
      await this.#pump(watched, { seal: true });
    };
    let limit: NodeJS.Timeout | undefined;
    await Promise.race([
      Promise.all([...this.#watched.values()].map(flush)),
      new Promise<void>((resolve) => {
        limit = setTimeout(resolve, this.#options.closeMs ?? CLOSE_MS);
        limit.unref();
      }),
    ]);
    clearTimeout(limit);
    this.#off = true;
  }

  #tick(): void {
    if (this.#off || Date.now() < this.#notBefore) return;
    for (const watched of this.#watched.values()) void this.#pump(watched);
  }

  /** Reads and sends the new lines of one transcript. Never rejects, and never runs twice at once for the same transcript. */
  #pump(watched: Watched, { seal = false } = {}): Promise<void> {
    if (this.#off || watched.stopped) return Promise.resolve();
    if (watched.sending !== undefined) return watched.sending;
    const sending = this.#send(watched, seal)
      .catch(() => {
        this.#later();
      })
      .finally(() => {
        watched.sending = undefined;
      });
    watched.sending = sending;
    return sending;
  }

  async #newLines(
    watched: Watched,
  ): Promise<{ lines: string[]; ends: number[] }> {
    if (watched.file === undefined) return { lines: [], ends: [] };
    const handle = await open(watched.file, "r");
    try {
      const { size } = await handle.stat();
      if (size <= watched.offset) return { lines: [], ends: [] };
      const buffer = Buffer.alloc(size - watched.offset);
      const { bytesRead } = await handle.read(
        buffer,
        0,
        buffer.length,
        watched.offset,
      );
      const text = buffer.subarray(0, bytesRead);
      const lines: string[] = [];
      const ends: number[] = [];
      let start = 0;
      for (let at = text.indexOf(10); at !== -1; at = text.indexOf(10, start)) {
        lines.push(text.subarray(start, at).toString("utf8"));
        ends.push(watched.offset + at + 1);
        start = at + 1;
      }
      return { lines, ends };
    } finally {
      await handle.close();
    }
  }

  async #send(watched: Watched, seal: boolean): Promise<void> {
    const { writer } = watched;
    watched.file ??= this.#options.fileOf(
      watched.agentSessionId,
      watched.subagent,
    );
    if (watched.file === undefined) return;
    if (!writer.known) {
      const probed = await writer.probe();
      if (probed === "later" || probed === "off") {
        this.#settle(watched, probed);
        return;
      }
      watched.skipBefore = probed.tail?.toLine ?? 0;
      writer.start(watched.skipBefore);
    }
    const { lines, ends } = await this.#newLines(watched);
    const { clean, mapEntry = (entry: TranscriptEntry) => entry } =
      this.#options;
    const composed = this.#composed.get(watched.agentId);
    const context = { partsOf: (text: string) => composed?.get(text) };
    for (let index = 0; index < lines.length; index++) {
      if (writer.full) {
        const outcome = await writer.flush();
        if (outcome !== "done") {
          this.#settle(watched, outcome);
          return;
        }
      }
      const number = watched.line;
      if (number >= watched.skipBefore) {
        writer.add(
          number + 1,
          normalizeLine(lines[index], number, context).map((entry) =>
            mapEntry(cleanEntry(entry, clean)),
          ),
        );
      }
      watched.line = number + 1;
      watched.offset = ends[index];
    }
    if (seal) writer.seal();
    this.#settle(watched, await writer.flush());
  }

  #settle(watched: Watched, outcome: Outcome): void {
    if (outcome === "done") {
      this.#pause = FIRST_PAUSE_MS;
    } else if (outcome === "later") {
      this.#later();
    } else if (outcome === "stopped") {
      watched.stopped = true;
    } else if (!this.#off) {
      this.#off = true;
      clearInterval(this.#timer);
      this.#options.log(
        "   (the site does not take the transcripts: it will not show what the agents read and did in this runner process)",
      );
    }
  }

  #later(): void {
    this.#notBefore = Date.now() + this.#pause;
    this.#pause = Math.min(this.#pause * 2, LONGEST_PAUSE_MS);
  }
}
