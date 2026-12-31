import type { HarnessValues } from "@tuja/agent-harness/types";
import type { AgentHarness } from "@tuja/agent-harness/types";
import { setLocale } from "@tuja/i18n/server-locale";
import type { SupportedLocale } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { notFound } from "next/navigation";
import "server-only";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { registeredAgents } from "#src/integration/registered-agents.ts";
import { inProject } from "#src/projects/in-project.ts";
import { currentValues } from "#src/values/current-values.ts";
import { agentPath } from "./agent-path.ts";

export interface OpenedAgent {
  projectId: string;
  agent: AgentHarness;
  values: HarnessValues;
  locale: SupportedLocale;
}

async function open(
  params: Promise<{ locale: string; agent?: string }>,
): Promise<OpenedAgent | undefined> {
  const given = await params;
  const locale = validateLocale(given.locale);
  setLocale(locale);
  const { projectId } = await requirePageSession(
    locale,
    given.agent === undefined ? "/" : agentPath(given.agent),
  );
  const opened = await inProject(getAgentsDb(), projectId, async (scope) => {
    const agents = await registeredAgents.list(scope);
    const agent =
      given.agent === undefined
        ? // The list on the page shows the helpers last.
          (agents.find(({ isHelper }) => !isHelper) ?? agents.at(0))
        : agents.find(({ id }) => id === given.agent);
    return agent && { agent, values: await currentValues(scope, agent.id) };
  });
  return opened && { ...opened, projectId, locale };
}

/** The agent of a page and its values, for a signed-in user. */
export async function openAgent(
  params: Promise<{ locale: string; agent: string }>,
): Promise<OpenedAgent> {
  return orNotFound(await open(params));
}

/** The first agent of the user's project, or undefined when the project has none. */
export function openFirstAgent(
  params: Promise<{ locale: string }>,
): Promise<OpenedAgent | undefined> {
  return open(params);
}

/** The value, or the 404 page when the code has no such part. */
export function orNotFound<T>(value: T | undefined): T {
  return value ?? notFound();
}
