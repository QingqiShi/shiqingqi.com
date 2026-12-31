import { setLocale } from "@tuja/i18n/server-locale";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { SIDEBAR_COLLAPSED_COOKIE } from "@tuja/ui/components/sidebar-collapsed-cookie";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { getPageSession } from "#src/auth/get-page-session.ts";
import { ConsoleFrame } from "#src/console/console-frame.tsx";
import { pageTitles } from "#src/console/page-titles.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { registeredAgents } from "#src/integration/registered-agents.ts";
import { inProject } from "#src/projects/in-project.ts";
import { ProjectProvider } from "#src/projects/project-provider.tsx";

export default async function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  setLocale(validateLocale((await params).locale));
  const session = await getPageSession();
  // A visitor who is not signed in sees the home page, without the frame.
  if (!session) return children;
  const agents = await inProject(
    getAgentsDb(),
    session.projectId,
    registeredAgents.list,
  );
  return (
    <ProjectProvider projectId={session.projectId}>
      <ConsoleFrame
        defaultCollapsed={
          (await cookies()).get(SIDEBAR_COLLAPSED_COOKIE)?.value === "1"
        }
        agents={agents.map((agent) => ({
          id: agent.id,
          name: agent.name,
          app: agent.app,
          isHelper: agent.isHelper ?? false,
          titles: pageTitles(agent),
        }))}
      >
        {children}
      </ConsoleFrame>
    </ProjectProvider>
  );
}
