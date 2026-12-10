import type { UIMessage } from "ai";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, UIMessage[]>();

vi.mock("@tuja/server-clients/get-redis-client", () => ({
  getRedisClient: () => ({
    get: (key: string) => Promise.resolve(store.get(key) ?? null),
  }),
}));

const { loadConversation } = await import("./load-conversation.ts");

const messages: UIMessage[] = [
  { id: "1", role: "user", parts: [{ type: "text", text: "hi" }] },
];

describe("loadConversation", () => {
  beforeEach(() => {
    store.clear();
  });

  it("finds a conversation saved under the old session key", async () => {
    store.set("chat-session:abc", messages);
    expect(await loadConversation("abc")).toEqual(messages);
  });

  it("prefers the conversation key when both exist", async () => {
    store.set("chat-session:abc", []);
    store.set("chat-conversation:abc", messages);
    expect(await loadConversation("abc")).toEqual(messages);
  });

  it("is null when nothing is stored", async () => {
    expect(await loadConversation("abc")).toBeNull();
  });
});
