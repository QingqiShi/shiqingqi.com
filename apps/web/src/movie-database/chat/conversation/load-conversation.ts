import { getRedisClient } from "@tuja/server-clients/get-redis-client";
import type { UIMessage } from "ai";
import "server-only";
import { KEY_PREFIX, LEGACY_KEY_PREFIX } from "./constants";

export async function loadConversation(
  conversationId: string,
): Promise<UIMessage[] | null> {
  const redis = getRedisClient();
  return (
    (await redis.get<UIMessage[]>(`${KEY_PREFIX}${conversationId}`)) ??
    (await redis.get<UIMessage[]>(`${LEGACY_KEY_PREFIX}${conversationId}`))
  );
}
