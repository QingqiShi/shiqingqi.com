import { valueOf } from "@tuja/agent-harness/value-of";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { List } from "@tuja/ui/components/list";
import { PageHeader } from "@tuja/ui/components/page-header";
import { agentPath } from "#src/console/agent-path.ts";
import { modelName } from "#src/console/model-name.ts";
import { openAgent } from "#src/console/open-agent.ts";
import { PART_NAMES } from "#src/console/part-names.ts";
import { PartRow } from "#src/console/part-row.tsx";

export default async function Page({
  params,
}: PageProps<"/[locale]/agents/[agent]/subagents">) {
  const { agent, values, locale } = await openAgent(params);
  return (
    <>
      <PageHeader size="sm" title={PART_NAMES.subagents[locale]} />
      <List>
        {agent.subagents.map(({ id, name, model }) => (
          <PartRow
            key={id}
            href={getLocalePath(agentPath(agent.id, "subagents", id), locale)}
            value={modelName(valueOf(values, model.key))}
          >
            {name[locale]}
          </PartRow>
        ))}
      </List>
    </>
  );
}
