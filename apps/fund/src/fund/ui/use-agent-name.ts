import { t } from "@tuja/i18n";
import type { AgentNames } from "../views/load-agent-names.ts";

/**
 * The name to show for a speaker or an author: the agent's name from the
 * roster, plain words for the server and the user, and the id itself for
 * an agent that is no longer on the roster.
 */
export function useAgentName(names: AgentNames): (id: string) => string {
  const server = t({ en: "System", zh: "系统" });
  const user = t({ en: "You", zh: "你" });
  return (id) => {
    if (Object.hasOwn(names, id)) return names[id];
    if (id === "server") return server;
    if (id === "owner") return user;
    return id;
  };
}
