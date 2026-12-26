import { isEnabled } from "@tuja/agent-harness/edited-text";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { List } from "@tuja/ui/components/list";
import { PageHeader } from "@tuja/ui/components/page-header";
import { agentPath } from "#src/console/agent-path.ts";
import { openAgent } from "#src/console/open-agent.ts";
import { PART_NAMES } from "#src/console/part-names.ts";
import { PartRow } from "#src/console/part-row.tsx";

export default async function Page({
  params,
}: PageProps<"/[locale]/agents/[agent]/skills">) {
  const { agent, edits, locale } = await openAgent(params);
  return (
    <>
      <PageHeader size="sm" title={PART_NAMES.skills[locale]} />
      <List>
        {agent.skills.map(({ name, description, body, enabledKey }) => (
          <PartRow
            key={name}
            href={getLocalePath(agentPath(agent.id, "skills", name), locale)}
            isEdited={description.key in edits || body.key in edits}
            isOff={!isEnabled(edits, enabledKey)}
          >
            {name}
          </PartRow>
        ))}
      </List>
    </>
  );
}
