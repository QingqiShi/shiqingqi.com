import { t } from "@tuja/i18n";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { ModelSettings } from "#src/console/model-settings.tsx";
import { openAgent } from "#src/console/open-agent.ts";
import { PART_NAMES } from "#src/console/part-names.ts";

export default async function Page({
  params,
}: PageProps<"/[locale]/agents/[agent]/model">) {
  const opened = await openAgent(params);
  const { agent, locale } = opened;
  return (
    <>
      <PageHeader size="sm" title={PART_NAMES.model[locale]} />
      <ModelSettings
        opened={opened}
        model={agent.model}
        effort={agent.effort}
      />
      {agent.runs ? (
        <Section
          title={t({ en: "When it runs", zh: "什么时候运行" })}
          description={agent.runs[locale]}
        />
      ) : null}
    </>
  );
}
