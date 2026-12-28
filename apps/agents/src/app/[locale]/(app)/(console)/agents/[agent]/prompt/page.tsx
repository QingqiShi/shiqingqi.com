import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { List } from "@tuja/ui/components/list";
import { PageHeader } from "@tuja/ui/components/page-header";
import { agentPath, partOfKey } from "#src/console/agent-path.ts";
import { HarnessTextField } from "#src/console/harness-text-field.tsx";
import { openAgent } from "#src/console/open-agent.ts";
import { WHOLE_PROMPT } from "#src/console/page-titles.ts";
import { PART_NAMES } from "#src/console/part-names.ts";
import { PartRow } from "#src/console/part-row.tsx";

export default async function Page({
  params,
}: PageProps<"/[locale]/agents/[agent]/prompt">) {
  const opened = await openAgent(params);
  const { agent, locale } = opened;
  const heading = PART_NAMES.prompt[locale];
  const hrefOf = (section: string) =>
    getLocalePath(agentPath(agent.id, "prompt", section), locale);

  if (agent.prompt.length === 1) {
    const [only] = agent.prompt;
    return (
      <>
        <PageHeader size="sm" title={heading} />
        <HarnessTextField
          opened={opened}
          text={only}
          title={PART_NAMES.prompt}
        />
      </>
    );
  }
  return (
    <>
      <PageHeader size="sm" title={heading} />
      <List>
        {agent.prompt.map(({ key, title, condition }) => (
          <PartRow
            key={key}
            href={hrefOf(partOfKey(key))}
            detail={condition?.[locale]}
          >
            {title[locale]}
          </PartRow>
        ))}
      </List>
      <List>
        <PartRow href={hrefOf(WHOLE_PROMPT.id)}>
          {t({ en: "Read it whole", zh: "连起来读全文" })}
        </PartRow>
      </List>
    </>
  );
}
