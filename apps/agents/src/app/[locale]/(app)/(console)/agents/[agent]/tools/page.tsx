import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { List } from "@tuja/ui/components/list";
import { PageHeader } from "@tuja/ui/components/page-header";
import { agentPath } from "#src/console/agent-path.ts";
import { openAgent } from "#src/console/open-agent.ts";
import { PART_NAMES } from "#src/console/part-names.ts";
import { PartRow } from "#src/console/part-row.tsx";

export default async function Page({
  params,
}: PageProps<"/[locale]/agents/[agent]/tools">) {
  const { agent, locale } = await openAgent(params);
  return (
    <>
      <PageHeader size="sm" title={PART_NAMES.tools[locale]} />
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
    </>
  );
}
