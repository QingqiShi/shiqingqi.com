import { isEnabled } from "@tuja/agent-harness/value-of";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { List } from "@tuja/ui/components/list";
import { PageHeader } from "@tuja/ui/components/page-header";
import { agentPath } from "#src/console/agent-path.ts";
import { openAgent, orNotFound } from "#src/console/open-agent.ts";
import { PartRow } from "#src/console/part-row.tsx";

export default async function Page({
  params,
}: PageProps<"/[locale]/agents/[agent]/tools/[group]">) {
  const { agent, values, locale } = await openAgent(params);
  const { group: id } = await params;
  const group = orNotFound(agent.tools.find((each) => each.id === id));
  return (
    <>
      <PageHeader size="sm" title={group.name[locale]} />
      <List>
        {group.tools.map(({ name, enabledKey }) => (
          <PartRow
            key={name}
            href={getLocalePath(agentPath(agent.id, "tools", id, name), locale)}
            isOff={enabledKey !== undefined && !isEnabled(values, enabledKey)}
          >
            {name}
          </PartRow>
        ))}
      </List>
    </>
  );
}
