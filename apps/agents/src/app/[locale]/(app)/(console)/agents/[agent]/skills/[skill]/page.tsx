import { t } from "@tuja/i18n";
import { PageHeader } from "@tuja/ui/components/page-header";
import { SettingList } from "@tuja/ui/components/setting-list";
import { editablePart } from "#src/console/editable-part.ts";
import { EnabledRow } from "#src/console/enabled-row.tsx";
import { HarnessTextField } from "#src/console/harness-text-field.tsx";
import { openAgent, orNotFound } from "#src/console/open-agent.ts";
import { sameName } from "#src/console/same-name.ts";
import { ON } from "#src/console/setting-label.ts";

export default async function Page({
  params,
}: PageProps<"/[locale]/agents/[agent]/skills/[skill]">) {
  const opened = await openAgent(params);
  const { agent, edits } = opened;
  const { skill: name } = await params;
  const skill = orNotFound(agent.skills.find((each) => each.name === name));
  return (
    <>
      <PageHeader size="sm" title={name} />
      <SettingList>
        <EnabledRow
          label={t({ en: "The agent can use it", zh: "允许使用" })}
          part={editablePart(agent, edits, {
            key: skill.enabledKey,
            title: sameName(name),
            original: ON,
          })}
        />
      </SettingList>
      <HarnessTextField
        opened={opened}
        text={skill.description}
        title={{ en: `${name}: description`, zh: `${name}：简介` }}
        label={t({
          en: "Description: the agent decides by it whether to load the skill",
          zh: "简介：智能体看它决定要不要用",
        })}
      />
      <HarnessTextField
        opened={opened}
        text={skill.body}
        title={sameName(name)}
        label={t({
          en: "Text: the agent reads it once it loads the skill",
          zh: "正文：用到时才读",
        })}
      />
    </>
  );
}
