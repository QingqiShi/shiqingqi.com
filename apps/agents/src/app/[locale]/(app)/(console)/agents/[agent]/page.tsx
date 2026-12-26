import { AgentOverview } from "#src/console/agent-overview.tsx";
import { openAgent } from "#src/console/open-agent.ts";

export default async function Page({
  params,
}: PageProps<"/[locale]/agents/[agent]">) {
  return <AgentOverview {...await openAgent(params)} />;
}
