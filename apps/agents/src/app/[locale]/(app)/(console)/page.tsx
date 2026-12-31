import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { PageProps } from "@tuja/i18n/types";
import { redirect } from "next/navigation";
import { AgentOverview } from "#src/console/agent-overview.tsx";
import { openFirstAgent } from "#src/console/open-agent.ts";

/** The first agent, beside the list. On a phone the list covers it. A user with no agents goes to the page that says how to connect an app. */
export default async function Page({ params }: PageProps) {
  const opened = await openFirstAgent(params);
  if (!opened) redirect(getLocalePath("/connect", (await params).locale));
  return <AgentOverview {...opened} />;
}
