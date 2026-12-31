import { PageHeader } from "@tuja/ui/components/page-header";
import { openAgent, orNotFound } from "#src/console/open-agent.ts";
import { ToolList } from "#src/console/tool-list.tsx";

export default async function Page({
  params,
}: PageProps<"/[locale]/agents/[agent]/tools/[group]">) {
  const opened = await openAgent(params);
  const { group: id } = await params;
  const group = orNotFound(opened.agent.tools.find((each) => each.id === id));
  return (
    <>
      <PageHeader size="sm" title={group.name[opened.locale]} />
      <ToolList opened={opened} group={group} />
    </>
  );
}
