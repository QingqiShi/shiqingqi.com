import type { PageProps } from "@tuja/i18n/types";
import { AgentOverview } from "#src/console/agent-overview.tsx";
import { AGENTS } from "#src/console/agents.ts";
import { openAgent } from "#src/console/open-agent.ts";

/** The first agent, beside the list. On a phone the list covers it. */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  const opened = await openAgent(
    Promise.resolve({ locale, agent: AGENTS[0].id }),
    "/",
  );
  return <AgentOverview {...opened} />;
}
