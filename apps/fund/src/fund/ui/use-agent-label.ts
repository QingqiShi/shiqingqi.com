import { t } from "@tuja/i18n";
import { useTeamTexts } from "#src/translation/use-team-texts.ts";
import type { Subagent } from "../runner-events/step-subagents.ts";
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

/** Past this length, a sub-agent's task is cut short under its desk. */
const LONGEST_TASK = 24;

/** What each kind of sub-agent is called. */
export function useSubagentKind(): (type: string) => string {
  const kinds: Partial<Record<string, string>> = {
    researcher: t({ en: "Researcher", zh: "研究员" }),
    "bear-case": t({ en: "Bear case", zh: "唱反调" }),
  };
  const helper = t({ en: "Sub-agent", zh: "子代理" });
  return (type) => kinds[type] ?? helper;
}

/** The name under each of `subagents` in the room: the few words that name its task, or its kind when they are missing. */
export function useSubagentLabel(
  subagents: readonly Subagent[],
): (subagent: Subagent) => string {
  const kindOf = useSubagentKind();
  const abouts = subagents
    .map(({ about }) => about)
    .filter((about) => about.trim() !== "");
  const shown = useTeamTexts(abouts);
  const tasks = new Map(
    abouts.map((about, index) => [about, shown[index].text]),
  );
  return ({ about, type }) => {
    const task = (tasks.get(about) ?? about).trim();
    if (task === "") return kindOf(type);
    return task.length > LONGEST_TASK
      ? `${task.slice(0, LONGEST_TASK - 1).trimEnd()}…`
      : task;
  };
}
