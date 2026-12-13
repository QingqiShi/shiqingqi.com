import { z } from "zod";
import { EMPTY_BODY } from "#src/fund/message-log/empty-body.ts";
import type { MessageLogLine, SpokenKind } from "./on-message-log-file.ts";
import type { ServerClient } from "./server-client.ts";

const messageLogSchema = z.object({
  teamSession: z.object({ id: z.string(), key: z.string() }),
  entries: z.array(
    z.object({
      position: z.number(),
      agent: z.string(),
      kind: z.string(),
      toAgents: z.array(z.string()),
      toEveryone: z.boolean(),
      body: z.string(),
    }),
  ),
});
const addedSchema = z.object({ position: z.number() });

/** The team session's message log as this runner process knows it, in position order. */
export class LocalMessageLog {
  readonly #server: ServerClient;
  #lines: MessageLogLine[] = [];
  #appending: Promise<unknown> = Promise.resolve();

  constructor(server: ServerClient) {
    this.#server = server;
  }

  get lines(): readonly MessageLogLine[] {
    return this.#lines;
  }

  /** True when the agent has an entry of its own other than a hand. */
  hasWorkOf(agentId: string): boolean {
    return this.#lines.some(
      ({ agent, kind }) =>
        agent === agentId && kind !== "hand" && kind !== "hand_down",
    );
  }

  /** Reads the message log of the open team session, and returns the team session's key (`sessionKeys`). */
  async read(asAgent: string): Promise<string> {
    const read = messageLogSchema.parse(
      await this.#server.must("read_message_log", {}, asAgent),
    );
    this.#lines = read.entries;
    return read.teamSession.key;
  }

  /**
   * Adds an entry. Entries are added one at a time, so the message log and
   * this list keep the same order; `then` runs as soon as the entry is in the
   * list, before the next one is added.
   */
  add<T>(
    agentId: string,
    kind: SpokenKind,
    body: string,
    {
      toAgents,
      toEveryone,
    }: { toAgents: readonly string[]; toEveryone: boolean },
    then: (line: MessageLogLine) => T,
  ): Promise<T> {
    const server = this.#server;
    const add = this.#appending.then(async () => {
      const text = body.trim() === "" ? EMPTY_BODY[kind] : body;
      let position = (this.#lines.at(-1)?.position ?? 0) + 1;
      if (server.teamSessionId !== undefined) {
        position = addedSchema.parse(
          await server.must(
            "add_to_message_log",
            { kind, body: text, toAgents, toEveryone },
            agentId,
          ),
        ).position;
      }
      const line: MessageLogLine = {
        position,
        agent: agentId,
        kind,
        toAgents: [...toAgents],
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
