import { GearSixIcon } from "@phosphor-icons/react/dist/ssr/GearSix";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Button } from "@tuja/ui/components/button";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { apiKeyStore } from "#src/api-keys/api-key-store.ts";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { ApiKeys } from "#src/connect/api-keys.tsx";
import { CopyBlock } from "#src/connect/copy-block.tsx";
import { agentsOf } from "#src/console/agents-of.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { Anchor } from "#src/links/anchor.tsx";
import { inProject } from "#src/projects/in-project.ts";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Connect an app", zh: "接入 app" }) };
}

/** How a user brings the agents of their own app here. It is the first page of a user who has none. */
export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  const { projectId } = await requirePageSession(locale, "/connect");
  const { keys, hasAgents } = await inProject(
    getAgentsDb(),
    projectId,
    async (scope) => ({
      keys: await apiKeyStore.list(scope),
      hasAgents: (await agentsOf(scope)).length > 0,
    }),
  );
  const day = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const title = t({ en: "Connect an app", zh: "接入 app" });
  return (
    <NavigationStack
      label={title}
      css={pageColumn.settings}
      back={
        hasAgents
          ? {
              href: getLocalePath("/", locale),
              label: t({ en: "Agents", zh: "智能体" }),
            }
          : null
      }
      toolbar={
        hasAgents ? null : (
          <Button
            look="ghost"
            href={getLocalePath("/settings", locale)}
            icon={<GearSixIcon weight="bold" />}
          >
            {t({ en: "Settings", zh: "设置" })}
          </Button>
        )
      }
    >
      <PageHeader
        title={title}
        description={t({
          en: "Your app registers its agents with this site. You then edit their prompts, tools and models, and the app reads the newest version each time an agent runs.",
          zh: "你的 app 把智能体登记到这里，之后你就在这里改提示词、工具和模型。智能体每次运行时，都会读到最新的版本。",
        })}
      />
      <Section
        level={2}
        look="heading"
        title={t({ en: "1. Make a key", zh: "1. 新建一个 key" })}
        description={t({
          en: "Set it as AGENTS_API_KEY in the environment of your app’s server.",
          zh: "把它存成你 app 服务器的环境变量 AGENTS_API_KEY。",
        })}
      >
        <ApiKeys
          keys={keys.map(({ id, ending, lastUsedAt }) => ({
            id,
            ending,
            lastUsedOn: lastUsedAt && day.format(lastUsedAt),
          }))}
        />
      </Section>
      <Section
        level={2}
        look="heading"
        title={t({
          en: "2. Give this to your coding agent",
          zh: "2. 把这段话发给你的编程助手",
        })}
        description={t({
          en: "Claude Code or another one, in the folder of your app.",
          zh: "比如 Claude Code，在你 app 的文件夹里打开。",
        })}
      >
        <CopyBlock
          text={t({
            en: "Read https://agents.qingqi.dev/integrate.md and connect the AI agents of this app to it. The API key is in the environment variable AGENTS_API_KEY.",
            zh: "请阅读 https://agents.qingqi.dev/integrate.md，把这个 app 的 AI 智能体接入进去。API key 在环境变量 AGENTS_API_KEY 里。",
          })}
        />
        <Text look="bodySmall" tone="muted">
          {t({ en: "To do it by hand, read the", zh: "想自己动手，请看" })}{" "}
          <Anchor href="/integrate.md" target="_blank">
            {t({ en: "integration guide", zh: "接入说明" })}
          </Anchor>
        </Text>
      </Section>
    </NavigationStack>
  );
}
