import { ALL_TOOLS } from "@tuja/agent-harness/all-tools";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { List } from "@tuja/ui/components/list";
import { PageHeader } from "@tuja/ui/components/page-header";
import { agentPath } from "#src/console/agent-path.ts";
import { openAgent } from "#src/console/open-agent.ts";
import { PART_NAMES } from "#src/console/part-names.ts";
import { PartRow } from "#src/console/part-row.tsx";
import { ToolList } from "#src/console/tool-list.tsx";

export default async function Page({
  params,
}: PageProps<"/[locale]/agents/[agent]/tools">) {
  const opened = await openAgent(params);
  const { agent, locale } = opened;
  const allTools = agent.tools.find(({ id }) => id === ALL_TOOLS.id);
  return (
    <>
      <PageHeader size="sm" title={PART_NAMES.tools[locale]} />
      {allTools ? (
        <ToolList opened={opened} group={allTools} />
      ) : (
        <List>
          {agent.tools.map(({ id, name, tools }) => (
            <PartRow
              key={id}
              href={getLocalePath(agentPath(agent.id, "tools", id), locale)}
              value={tools.length}
            >
              {name[locale]}
            </PartRow>
          ))}
        </List>
      )}
    </>
  );
}
