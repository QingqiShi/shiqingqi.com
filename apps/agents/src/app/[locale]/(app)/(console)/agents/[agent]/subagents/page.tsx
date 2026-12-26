import { editedText } from "@tuja/agent-harness/edited-text";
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
  const { agent, edits, locale } = await openAgent(params);
  return (
    <>
      <PageHeader size="sm" title={PART_NAMES.subagents[locale]} />
      <List>
        {agent.subagents.map(({ id, name, model, prompt, description }) => (
          <PartRow
            key={id}
            href={getLocalePath(agentPath(agent.id, "subagents", id), locale)}
            isEdited={[...prompt, ...(description ? [description] : [])].some(
              ({ key }) => key in edits,
            )}
            value={modelName(editedText(edits, model.key, model.value))}
          >
            {name[locale]}
          </PartRow>
        ))}
      </List>
    </>
  );
}
