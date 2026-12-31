import type { HarnessValues } from "@tuja/agent-harness/types";
import type { AgentHarness } from "@tuja/agent-harness/types";
import { setLocale } from "@tuja/i18n/server-locale";
import type { SupportedLocale } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { notFound } from "next/navigation";
import "server-only";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { inProject } from "#src/projects/in-project.ts";
import { currentValues } from "#src/values/current-values.ts";
import { agentPath } from "./agent-path.ts";
import { agentsOf } from "./agents-of.ts";

export interface OpenedAgent {
  projectId: string;
  agent: AgentHarness;
  values: HarnessValues;
  locale: SupportedLocale;
}

/** The agent of a page and its values, for a signed-in user. Without `agent`, it is the first agent of the user's project. */
export async function openAgent(
  params: Promise<{ locale: string; agent?: string }>,
): Promise<OpenedAgent> {
  const given = await params;
  const locale = validateLocale(given.locale);
  setLocale(locale);
  const { projectId } = await requirePageSession(
    locale,
    given.agent === undefined ? "/" : agentPath(given.agent),
  );
  const agents = agentsOf(projectId);
  const agent =
    given.agent === undefined
      ? agents.at(0)
      : agents.find(({ id }) => id === given.agent);
  if (!agent) notFound();
  return {
    projectId,
    agent,
    locale,
    values: await inProject(getAgentsDb(), projectId, (scope) =>
      currentValues(scope, agent.id),
    ),
  };
}

/** The value, or the 404 page when the code has no such part. */
export function orNotFound<T>(value: T | undefined): T {
  return value ?? notFound();
}
