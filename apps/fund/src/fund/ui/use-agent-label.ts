import { t } from "@tuja/i18n";
import type { RoomAgent } from "../views/load-live-message-log.ts";
import { shortName } from "./short-name.ts";

/** A name short enough to stand under an agent in the room: the role of a fixed agent, an analyst's short name. */
export function useAgentLabel(): (agent: RoomAgent) => string {
  const pm = t({ en: "Portfolio manager", zh: "基金经理" });
  const risk = t({ en: "Risk officer", zh: "风控官" });
  return (agent) =>
    agent.role === "pm"
      ? pm
      : agent.role === "risk"
        ? risk
        : shortName(agent.name);
}
