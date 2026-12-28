import { insertedSections, promptOf } from "@tuja/agent-harness/value-of";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Text } from "@tuja/ui/components/text";
import { partOfKey } from "#src/console/agent-path.ts";
import { HarnessTextField } from "#src/console/harness-text-field.tsx";
import { openAgent, orNotFound } from "#src/console/open-agent.ts";
import { WHOLE_PROMPT } from "#src/console/page-titles.ts";
import { sectionNote } from "#src/console/section-note.ts";
import { wholePromptNote } from "#src/console/whole-prompt-note.ts";

export default async function Page({
  params,
}: PageProps<"/[locale]/agents/[agent]/prompt/[section]">) {
  const opened = await openAgent(params);
  const { agent, values, locale } = opened;
  const { section: id } = await params;
  if (id === WHOLE_PROMPT.id) {
    return (
      <>
        <PageHeader
          size="sm"
          title={WHOLE_PROMPT.title[locale]}
          description={wholePromptNote(opened)}
        />
        <Text verbatim>
          {promptOf(
            agent.prompt,
            values,
            insertedSections(agent.prompt, values),
          )}
        </Text>
      </>
    );
  }
  const section = orNotFound(
    agent.prompt.find(({ key }) => partOfKey(key) === id),
  );
  return (
    <>
      <PageHeader
        size="sm"
        title={section.title[locale]}
        description={sectionNote(section, opened)}
      />
      <HarnessTextField opened={opened} text={section} title={section.title} />
    </>
  );
}
