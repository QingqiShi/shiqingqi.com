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
/** The statuses that mean the server takes no transcript from this runner process: it does not know the tool, or does not know this runner. */
const NO_REPORTS = new Set([401, 403, 404]);
/** The statuses that mean the same part should be sent again later. */
const LATER = new Set([408, 429]);

export interface TranscriptChunk {
  v: typeof TRANSCRIPT_VERSION;
  agentSessionId: string;
  fromLine: number;
  toLine: number;
  entries: TranscriptEntry[];
}

export interface TranscriptReporterOptions {
  /** Sends one part of the agent's transcript, with its own time limit. It may reject. */
  send: (agentId: string, chunk: TranscriptChunk) => Promise<ServerAnswer>;
  /** The path of the agent session's transcript file, or undefined until the agent process has created it. */
  fileOf: (agentSessionId: string) => string | undefined;
  /** Removes the runner's secrets from a text. */
  clean: (text: string) => string;
  log: (line: string) => void;
  /** How often it checks for new lines. Defaults to `TICK_MS`. */
  tickMs?: number;
  /** How long `close` may spend sending what is left. Defaults to `CLOSE_MS`. */
  closeMs?: number;
  /** Transforms each entry after `clean`, for example a dev tool that shifts its times. */
  mapEntry?: (entry: TranscriptEntry) => TranscriptEntry;
}

interface Watched {
  agentId: string;
  agentSessionId: string;
  file: string | undefined;
  /** The number of bytes of the file already sent, or read and found to give nothing to send. */
  offset: number;
  /** The number of lines in those bytes. */
  line: number;
  /** Lines before this number are skipped, because the server already has them. */
  skipBefore: number;
  sending: Promise<void> | undefined;
}

const answerSchema = z.object({ toLine: z.number().int().min(0) });
const deniedSchema = z.object({ error: z.object({ code: z.string() }) });

/**
 * Sends the transcripts of a runner process's agent sessions to the server,
 * so that the site can show what each agent read, thought and did. About
 * every 15 s, and when a turn's attempt ends, it reads the new complete
 * lines of each transcript file. It sends them in parts of at most
 * `CHUNK_BYTES`. Each part names its lines, so sending a part twice changes
 * nothing.
 *
 * The runner process never waits for the reporter and never fails because
 * of it. When the server cannot take a part now, the reporter reads the part
 * from the file again and sends it later. When the server denies a part, the
 * reporter drops it. When the server takes no transcripts, the reporter
 * sends no more. Its timer does not keep the process alive.
 */
export class TranscriptReporter {
  readonly #options: TranscriptReporterOptions;
  readonly #timer: NodeJS.Timeout;
  readonly #watched = new Map<string, Watched>();
  /** For each agent, the parts of each message the runner composed, keyed by the message text. */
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

  /** Starts watching the transcript that the agent's agent session `agentSessionId` writes. */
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

  /** Sends what is new for at most `CLOSE_MS`, then stops reporting. */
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

  /** Reads and sends the new lines of one transcript. Never rejects, and never runs twice at once for the same transcript. */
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

  /** True when the part needs no more sending: the server kept it, or denied it for good. */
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
