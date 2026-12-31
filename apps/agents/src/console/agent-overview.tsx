import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { PageHeader } from "@tuja/ui/components/page-header";
import { AgentMap } from "./agent-map.tsx";
import { agentPath } from "./agent-path.ts";
import { isFirstPartyAgent } from "./agents-of.ts";
import type { OpenedAgent } from "./open-agent.ts";
import { RemoveAgent } from "./remove-agent.tsx";

/** An agent on one screen: its name, and the map of its parts. */
export function AgentOverview({ agent, values, locale }: OpenedAgent) {
  return (
    <>
      <PageHeader
        size="sm"
        title={agent.name[locale]}
        description={agent.purpose?.[locale]}
      />
      <AgentMap
        agent={agent}
        values={values}
        locale={locale}
        hrefOf={(part) => getLocalePath(agentPath(agent.id, part), locale)}
      />
      {isFirstPartyAgent(agent.id) ? null : <RemoveAgent agentId={agent.id} />}
    </>
  );
}
