import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { SupportedLocale } from "@tuja/i18n/types";
import { breakpoints } from "@tuja/ui/breakpoints.stylex";
import { Button } from "@tuja/ui/components/button";
import { Card } from "@tuja/ui/components/card";
import { CardContent } from "@tuja/ui/components/card-content";
import { Divider } from "@tuja/ui/components/divider";
import { Heading } from "@tuja/ui/components/heading";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { row, stack } from "@tuja/ui/primitives/stack.stylex";
import { controlSize, rhythm } from "@tuja/ui/tokens.stylex";
import { ConnectPrompt } from "#src/connect/connect-prompt.tsx";
import { AgentMap } from "#src/console/agent-map.tsx";
import { LanguageButton } from "#src/i18n/language-button.tsx";
import { Anchor } from "#src/links/anchor.tsx";
import { AgentsLogo } from "#src/pwa/agents-logo.tsx";
import { sampleAgent } from "./sample-agent.ts";

const SOURCE_URL =
  "https://github.com/QingqiShi/shiqingqi.com/tree/master/apps/agents";

/** The home page for a visitor who is not signed in: what the service does, how an app connects, and what it keeps. */
export function HomePage({ locale }: { locale: SupportedLocale }) {
  const { harness, initialValues } = sampleAgent;
  const signInHref = getLocalePath("/sign-in", locale);
  const name = t({ en: "Agents", zh: "智能体" });
  return (
    <NavigationStack label={name} css={pageColumn.base}>
      <div css={[row.item, styles.ends]}>
        <div css={row.tight}>
          <AgentsLogo css={styles.logo} />
          <Text as="span" look="label">
            {name}
          </Text>
        </div>
        <Button look="ghost" href={signInHref} bleed="end">
          {t({ en: "Sign in", zh: "登录" })}
        </Button>
      </div>
      <div css={[stack.section, styles.main]}>
        <div css={styles.hero}>
          <div css={stack.group}>
            <div css={stack.item}>
              <Heading level={1} look="display">
                {t({
                  en: "Edit your AI agents without a deployment",
                  zh: "改 AI 智能体，不用重新部署",
                })}
              </Heading>
              <Text>
                {t({
                  en: "Keep the prompts, tools, skills and models of your agents on one site. Change a sentence, save it, and your app uses it the next time the agent runs.",
                  zh: "把智能体的提示词、工具、技能和模型放在一个网站上。改一句话，保存，你的 app 下次运行智能体时就会用上。",
                })}
              </Text>
            </div>
            <div css={stack.item}>
              <Text look="label">
                {t({
                  en: "To connect your app, give this to your coding agent",
                  zh: "想接入你的 app，把这段话发给你的编程助手",
                })}
              </Text>
              <ConnectPrompt />
              <Anchor href="/integrate.md" target="_blank">
                {t({ en: "Integration guide", zh: "接入说明" })}
              </Anchor>
            </div>
          </div>
          <Card>
            <CardContent>
              <div css={stack.group}>
                <Text look="label">{harness.name[locale]}</Text>
                <AgentMap
                  agent={harness}
                  values={initialValues}
                  locale={locale}
                />
              </div>
            </CardContent>
          </Card>
        </div>
        <div css={styles.steps}>
          <Section
            level={2}
            look="heading"
            title={t({ en: "1. Your app connects", zh: "1. 你的 app 接入" })}
            description={t({
              en: "Your coding agent, such as Claude Code, does the work. You approve the connection once, and each deployment then registers your agents.",
              zh: "活都由 Claude Code 这样的编程助手来干，你只点一次同意。之后每次部署，智能体都会自动登记过来。",
            })}
          />
          <Section
            level={2}
            look="heading"
            title={t({ en: "2. You edit", zh: "2. 你来修改" })}
            description={t({
              en: "Reword a prompt, pick another model or turn a tool off. Every earlier version stays, and a deployment never undoes your edit.",
              zh: "改措辞、换模型、关掉工具。每个历史版本都留着，重新部署也不会盖掉你的修改。",
            })}
          />
          <Section
            level={2}
            look="heading"
            title={t({ en: "3. Your app reads", zh: "3. 你的 app 读取" })}
            description={t({
              en: "Before a run, a second request returns the whole prompt, the model and the tools that are on. It works with any model.",
              zh: "运行前再发一个请求，拿到完整的提示词、模型和开着的工具。用哪家的模型都行。",
            })}
          />
        </div>
        <Section
          level={2}
          look="heading"
          title={t({ en: "What this site stores", zh: "这个网站存什么" })}
          description={t({
            en: "Your email, and the texts and settings of your agents, in a database that the maker of this site runs. Your app calls the model itself, so this site never gets a conversation or the key of your model provider. When you delete an agent or your account, it stops working at once. This site keeps the data, so that you can restore it.",
            zh: "你的邮箱，以及智能体的文字和设置，放在本站作者管理的数据库里。模型由你的 app 自己调用，所以对话内容和模型的 key 都不会经过这里。删除智能体或账号会立刻生效，数据仍会保留在本站，方便你以后恢复。",
          })}
        />
      </div>
      <footer css={stack.item}>
        <Divider />
        <div css={[row.item, styles.ends]}>
          <Text as="span" look="caption" tone="muted">
            <Anchor href={SOURCE_URL} target="_blank" tone="muted">
              {t({ en: "Source on GitHub", zh: "源码在 GitHub" })}
            </Anchor>
          </Text>
          <LanguageButton bleed="end" />
        </div>
      </footer>
    </NavigationStack>
  );
}

const styles = stylex.create({
  ends: {
    justifyContent: "space-between",
  },
  logo: {
    flexShrink: 0,
    inlineSize: controlSize._8,
    blockSize: controlSize._8,
  },
  main: {
    paddingBlock: rhythm.section,
  },
  hero: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [breakpoints.lg]: "repeat(2, minmax(0, 1fr))",
    },
    alignItems: "center",
    gap: rhythm.section,
  },
  steps: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [breakpoints.md]: "repeat(3, minmax(0, 1fr))",
    },
    gap: rhythm.group,
  },
});
