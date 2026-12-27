import { t } from "@tuja/i18n";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { HarnessTextField } from "#src/console/harness-text-field.tsx";
import { ModelSettings } from "#src/console/model-settings.tsx";
import { openAgent, orNotFound } from "#src/console/open-agent.ts";

export default async function Page({
  params,
}: PageProps<"/[locale]/agents/[agent]/subagents/[subagent]">) {
  const opened = await openAgent(params);
  const { agent, locale } = opened;
  const { subagent: id } = await params;
  const { name, model, effort, description, prompt, tools } = orNotFound(
    agent.subagents.find((each) => each.id === id),
  );
  return (
    <>
      <PageHeader size="sm" title={name[locale]} />
      <ModelSettings opened={opened} model={model} effort={effort} of={name} />
      {description ? (
        <HarnessTextField
          opened={opened}
          text={description}
          title={{ en: `${name.en}: description`, zh: `${name.zh}：简介` }}
          label={t({
            en: "Description: the agent decides by it when to start this one",
            zh: "简介：主智能体看它决定什么时候派活",
          })}
        />
      ) : null}
      {prompt.map((section) => (
        <HarnessTextField
          key={section.key}
          opened={opened}
          text={section}
          title={{
            en: `${name.en}: ${section.title.en}`,
            zh: `${name.zh}：${section.title.zh}`,
          }}
          label={section.title[locale]}
        />
      ))}
      <Section title={t({ en: "Tools", zh: "工具" })}>
        <List>
          {tools.map((tool) => (
            <ListRow key={tool}>{tool}</ListRow>
          ))}
        </List>
      </Section>
    </>
  );
}
