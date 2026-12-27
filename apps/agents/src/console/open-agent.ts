import type { HarnessValues } from "@tuja/agent-harness/types";
import type { AgentHarness } from "@tuja/agent-harness/types";
import { setLocale } from "@tuja/i18n/server-locale";
import type { SupportedLocale } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { notFound } from "next/navigation";
import "server-only";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { currentValues } from "#src/values/current-values.ts";
import { agentPath } from "./agent-path.ts";
import { AGENTS } from "./agents.ts";

export interface OpenedAgent {
  agent: AgentHarness;
  values: HarnessValues;
  locale: SupportedLocale;
}

/** The agent of a page and its values, for a signed-in user. */
export async function openAgent(
  params: Promise<{ locale: string; agent: string }>,
  path?: string,
): Promise<OpenedAgent> {
  const given = await params;
  const locale = validateLocale(given.locale);
  setLocale(locale);
  await requirePageSession(locale, path ?? agentPath(given.agent));
  const agent = AGENTS.find(({ id }) => id === given.agent);
  if (!agent) notFound();
  return {
    agent,
    locale,
    values: await currentValues(getAgentsDb(), agent.id),
  };
}

/** The value, or the 404 page when the code has no such part. */
export function orNotFound<T>(value: T | undefined): T {
  return value ?? notFound();
}
