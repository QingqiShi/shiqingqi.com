import { getRedisClient } from "@tuja/server-clients/get-redis-client";
import type { UIMessage } from "ai";
import "server-only";
import { KEY_PREFIX, TTL_SECONDS } from "./constants";

export async function saveConversation(
  conversationId: string,
  messages: UIMessage[],
): Promise<void> {
  const redis = getRedisClient();
  await redis.set(`${KEY_PREFIX}${conversationId}`, messages, {
    ex: TTL_SECONDS,
  });
}
