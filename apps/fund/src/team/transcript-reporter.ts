import { open } from "node:fs/promises";
import { z } from "zod";
import {
  CHUNK_BYTES,
  TRANSCRIPT_VERSION,
  type PromptPart,
  type TranscriptEntry,
} from "#src/fund/runner/transcript-entry.ts";
import { cleanEntry, normalizeLine } from "./normalize-line.ts";
import type { ServerAnswer } from "./server-client.ts";

const TICK_MS = 15_000;
const FIRST_PAUSE_MS = 5_000;
const LONGEST_PAUSE_MS = 60_000;
const CLOSE_MS = 5_000;
/** The answers of a server that will take no transcript of this runner process: it does not know the tool, or not this runner. */
const NO_REPORTS = new Set([401, 403, 404]);
/** The answers that say to send the same part again later. */
const LATER = new Set([408, 429]);

export interface TranscriptChunk {
  v: typeof TRANSCRIPT_VERSION;
  agentSessionId: string;
  fromLine: number;
  toLine: number;
  entries: TranscriptEntry[];
}

export interface TranscriptReporterOptions {
  /** Sends one part of the agent's transcript with a time limit of its own. It may reject. */
  send: (agentId: string, chunk: TranscriptChunk) => Promise<ServerAnswer>;
  /** The file of an agent session's transcript, once the agent process has made it. */
  fileOf: (agentSessionId: string) => string | undefined;
  /** Takes the secrets of the host program out of a text. */
  clean: (text: string) => string;
  log: (line: string) => void;
  /** How often it looks for new lines; `TICK_MS` when not given. */
  tickMs?: number;
  /** How long `close` sends what is left; `CLOSE_MS` when not given. */
  closeMs?: number;
  /** Changes each entry after `clean`, such as a dev tool that moves its time. */
  mapEntry?: (entry: TranscriptEntry) => TranscriptEntry;
}

interface Watched {
  agentId: string;
  agentSessionId: string;
  file: string | undefined;
  /** The bytes of the file that the site has, or that gave nothing to send. */
  offset: number;
  /** The lines in those bytes. */
  line: number;
  /** Lines before this one are skipped: the site has them already. */
  skipBefore: number;
  sending: Promise<void> | undefined;
}

const answerSchema = z.object({ toLine: z.number().int().min(0) });
const deniedSchema = z.object({ error: z.object({ code: z.string() }) });

/**
 * Gives the server the transcripts of the agent sessions of a runner
 * process, so that the site can show what each agent read, thought and did.
 * It reads the new complete lines of each file about every 15 s and when a
 * turn's attempt ends, and sends them as parts of at most `CHUNK_BYTES` that
 * name their lines, so that a part sent again changes nothing. The runner
 * process never waits for it and never fails with it: a part that the
 * server cannot take now is read and sent again later from the file, one it
 * denies is dropped, and a server that takes no transcript gets no more. Its
 * timer does not keep the process alive.
 */
export class TranscriptReporter {
  readonly #options: TranscriptReporterOptions;
  readonly #timer: NodeJS.Timeout;
  readonly #watched = new Map<string, Watched>();
  /** The parts of the messages composed for each agent, by their text. */
  readonly #composed = new Map<string, Map<string, readonly PromptPart[]>>();
  #off = false;
  #denied = false;
  #notBefore = 0;
  #pause = FIRST_PAUSE_MS;

  constructor(options: TranscriptReporterOptions) {
    this.#options = options;
    this.#timer = setInterval(() => {
      this.#tick();
    }, options.tickMs ?? TICK_MS);
    this.#timer.unref();
  }

  /** The agent's agent session `agentSessionId` writes a transcript to send. */
  watch(agentId: string, agentSessionId: string): void {
    if (this.#off || this.#watched.has(agentSessionId)) return;
    this.#watched.set(agentSessionId, {
      agentId,
      agentSessionId,
      file: undefined,
      offset: 0,
      line: 0,
      skipBefore: 0,
      sending: undefined,
    });
  }

  /** The program sent the agent `text`, which it composed of `parts`. */
  composed(agentId: string, text: string, parts: readonly PromptPart[]): void {
    if (this.#off) return;
    const texts =
      this.#composed.get(agentId) ?? new Map<string, readonly PromptPart[]>();
    texts.set(text, parts);
    this.#composed.set(agentId, texts);
  }

  /** Sends soon what is new in the agent session's transcript, such as at the end of a turn. */
  nudge(agentSessionId: string): void {
    const watched = this.#watched.get(agentSessionId);
    if (watched === undefined || Date.now() < this.#notBefore) return;
    void this.#pump(watched);
  }

  /** Sends what is new, for `CLOSE_MS` at most, and reports no more. */
  async close(): Promise<void> {
    clearInterval(this.#timer);
    if (this.#off) return;
    const flush = async () => {
      for (const watched of this.#watched.values()) {
        await watched.sending;
        await this.#pump(watched);
      }
    };
    let limit: NodeJS.Timeout | undefined;
    await Promise.race([
      flush(),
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

  /** Reads and sends what is new in one transcript; never rejects, and runs once at a time for it. */
  #pump(watched: Watched): Promise<void> {
    if (this.#off) return Promise.resolve();
    if (watched.sending !== undefined) return watched.sending;
    const sending = this.#send(watched)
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
    watched.file ??= this.#options.fileOf(watched.agentSessionId);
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

  async #send(watched: Watched): Promise<void> {
    const { lines, ends } = await this.#newLines(watched);
    const { clean, mapEntry = (entry: TranscriptEntry) => entry } =
      this.#options;
    const composed = this.#composed.get(watched.agentId);
    const context = { partsOf: (text: string) => composed?.get(text) };
    let index = 0;
    while (index < lines.length && !this.#off) {
      const fromLine = watched.line;
      const entries: TranscriptEntry[] = [];
      let bytes = 0;
      let end = index;
      while (end < lines.length) {
        const number = watched.line + (end - index);
        const more =
          number < watched.skipBefore
            ? []
            : normalizeLine(lines[end], number, context).map((entry) =>
                mapEntry(cleanEntry(entry, clean)),
              );
        const size = more.reduce(
          (sum, entry) => sum + Buffer.byteLength(JSON.stringify(entry)) + 1,
          0,
        );
        if (entries.length > 0 && bytes + size > CHUNK_BYTES) break;
        entries.push(...more);
        bytes += size;
        end += 1;
      }
      const toLine = fromLine + (end - index);
      const advance = (line: number) => {
        const through = Math.min(line, toLine) - fromLine;
        watched.line = fromLine + through;
        watched.offset = ends[index + through - 1] ?? watched.offset;
        watched.skipBefore = Math.max(watched.skipBefore, line);
        index += through;
      };
      if (entries.length === 0) {
        advance(toLine);
        continue;
      }
      const answer = await this.#options.send(watched.agentId, {
        v: TRANSCRIPT_VERSION,
        agentSessionId: watched.agentSessionId,
        fromLine,
        toLine,
        entries,
      });
      if (!this.#answered(answer)) return;
      const has = answer.ok ? answerSchema.safeParse(answer.body) : undefined;
      advance(
        has?.success === true
          ? Math.max(has.data.toLine, fromLine + 1)
          : toLine,
      );
    }
  }

  /** True when the part is done with: kept, or denied for good. */
  #answered(answer: ServerAnswer): boolean {
    if (answer.ok) {
      this.#pause = FIRST_PAUSE_MS;
      return true;
    }
    const code = deniedSchema.safeParse(answer.body).data?.error.code;
    if (
      NO_REPORTS.has(answer.status) ||
      (answer.status === 503 && code === "not_configured")
    ) {
      this.#off = true;
      clearInterval(this.#timer);
      this.#options.log(
        `   (the site does not take the transcripts, answer ${String(answer.status)}: it will not show what the agents read and did in this runner process)`,
      );
      return false;
    }
    if (answer.status >= 500 || LATER.has(answer.status)) {
      this.#later();
      return false;
    }
    if (!this.#denied) {
      this.#denied = true;
      this.#options.log(
        `   (the site denied a part of a transcript, answer ${String(answer.status)}: it will show that agent's transcript with a gap)`,
      );
    }
    return true;
  }

  #later(): void {
    this.#notBefore = Date.now() + this.#pause;
    this.#pause = Math.min(this.#pause * 2, LONGEST_PAUSE_MS);
  }
}
