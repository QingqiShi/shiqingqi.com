import type { PageProps } from "@tuja/i18n/types";
import { AgentOverview } from "#src/console/agent-overview.tsx";
import { openAgent } from "#src/console/open-agent.ts";

/** The first agent, beside the list. On a phone the list covers it. */
export default async function Page({ params }: PageProps) {
  return <AgentOverview {...await openAgent(params)} />;
}
