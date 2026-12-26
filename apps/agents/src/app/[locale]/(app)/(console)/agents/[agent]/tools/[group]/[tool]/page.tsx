import { t } from "@tuja/i18n";
import { PageHeader } from "@tuja/ui/components/page-header";
import { SettingList } from "@tuja/ui/components/setting-list";
import { editablePart } from "#src/console/editable-part.ts";
import { EnabledRow } from "#src/console/enabled-row.tsx";
import { HarnessTextField } from "#src/console/harness-text-field.tsx";
import { openAgent, orNotFound } from "#src/console/open-agent.ts";
import { sameName } from "#src/console/same-name.ts";
import { ON } from "#src/console/setting-label.ts";
import { ToolInput } from "#src/console/tool-input.tsx";

export default async function Page({
  params,
}: PageProps<"/[locale]/agents/[agent]/tools/[group]/[tool]">) {
  const opened = await openAgent(params);
  const { agent, edits } = opened;
  const { tool: encoded } = await params;
  const name = decodeURIComponent(encoded);
  const tool = orNotFound(
    agent.tools
      .flatMap(({ tools }) => tools)
      .find((each) => each.name === name),
  );
  return (
    <>
      <PageHeader size="sm" title={name} />
      {tool.enabledKey === undefined ? null : (
        <SettingList>
          <EnabledRow
            label={t({ en: "The agent can use it", zh: "允许使用" })}
            part={editablePart(agent, edits, {
              key: tool.enabledKey,
              title: sameName(name),
              original: ON,
            })}
          />
        </SettingList>
      )}
      <HarnessTextField
        opened={opened}
        text={tool.description}
        title={sameName(name)}
        label={t({ en: "Description", zh: "说明" })}
      />
      <ToolInput input={tool.input} />
    </>
  );
}
