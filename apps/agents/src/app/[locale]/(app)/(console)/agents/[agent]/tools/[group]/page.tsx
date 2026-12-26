import { isEnabled } from "@tuja/agent-harness/edited-text";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { List } from "@tuja/ui/components/list";
import { PageHeader } from "@tuja/ui/components/page-header";
import { agentPath } from "#src/console/agent-path.ts";
import { openAgent, orNotFound } from "#src/console/open-agent.ts";
import { PartRow } from "#src/console/part-row.tsx";

export default async function Page({
  params,
}: PageProps<"/[locale]/agents/[agent]/tools/[group]">) {
  const { agent, edits, locale } = await openAgent(params);
  const { group: id } = await params;
  const group = orNotFound(agent.tools.find((each) => each.id === id));
  return (
    <>
      <PageHeader size="sm" title={group.name[locale]} />
      <List>
        {group.tools.map(({ name, description, enabledKey }) => (
          <PartRow
            key={name}
            href={getLocalePath(agentPath(agent.id, "tools", id, name), locale)}
            isEdited={description.key in edits}
            isOff={enabledKey !== undefined && !isEnabled(edits, enabledKey)}
          >
            {name}
          </PartRow>
        ))}
      </List>
    </>
  );
}
