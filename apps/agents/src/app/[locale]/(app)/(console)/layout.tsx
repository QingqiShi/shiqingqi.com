import { setLocale } from "@tuja/i18n/server-locale";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { SIDEBAR_COLLAPSED_COOKIE } from "@tuja/ui/components/sidebar-collapsed-cookie";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AGENTS } from "#src/console/agents.ts";
import { ConsoleFrame } from "#src/console/console-frame.tsx";
import { pageTitles } from "#src/console/page-titles.ts";

export default async function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  setLocale(validateLocale((await params).locale));
  return (
    <ConsoleFrame
      defaultCollapsed={
        (await cookies()).get(SIDEBAR_COLLAPSED_COOKIE)?.value === "1"
      }
      agents={AGENTS.map((agent) => ({
        id: agent.id,
        name: agent.name,
        app: agent.app,
        isHelper: agent.isHelper ?? false,
        titles: pageTitles(agent),
      }))}
    >
      {children}
    </ConsoleFrame>
  );
}
