import type { ToolGroup } from "@tuja/agent-harness/types";
import { isEnabled } from "@tuja/agent-harness/value-of";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { List } from "@tuja/ui/components/list";
import { agentPath } from "./agent-path.ts";
import type { OpenedAgent } from "./open-agent.ts";
import { PartRow } from "./part-row.tsx";

/** The tools of a group, each as a link to its page. */
export function ToolList({
  opened: { agent, values, locale },
  group,
}: {
  opened: OpenedAgent;
  group: ToolGroup;
}) {
  return (
    <List>
      {group.tools.map(({ name, enabledKey }) => (
        <PartRow
          key={name}
          href={getLocalePath(
            agentPath(agent.id, "tools", group.id, name),
            locale,
          )}
          isOff={enabledKey !== undefined && !isEnabled(values, enabledKey)}
        >
          {name}
        </PartRow>
      ))}
    </List>
  );
}
