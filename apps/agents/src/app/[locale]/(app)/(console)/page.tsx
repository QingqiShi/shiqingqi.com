import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getPageSession } from "#src/auth/get-page-session.ts";
import { AgentOverview } from "#src/console/agent-overview.tsx";
import { openFirstAgent } from "#src/console/open-agent.ts";
import { HomePage } from "#src/home-page/home-page.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return {
    description: t({
      en: "Edit the prompts, tools and models of your AI agents without a deployment.",
      zh: "不用重新部署，就能改 AI 智能体的提示词、工具和模型。",
    }),
    robots: { index: true, follow: true },
  };
}

/**
 * For a signed-in user, the first agent beside the list. On a phone the list
 * covers it. A user with no agents goes to the page that says how to connect
 * an app. Anyone else sees the home page.
 */
export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  if (!(await getPageSession())) return <HomePage locale={locale} />;
  const opened = await openFirstAgent(params);
  if (!opened) redirect(getLocalePath("/connect", locale));
  return <AgentOverview {...opened} />;
}
