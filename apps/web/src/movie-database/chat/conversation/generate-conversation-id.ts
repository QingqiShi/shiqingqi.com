import { randomUUID } from "crypto";
import "server-only";

export function generateConversationId(): string {
  return randomUUID();
}
