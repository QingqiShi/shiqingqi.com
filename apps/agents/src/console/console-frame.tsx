"use client";

import { GearSixIcon } from "@phosphor-icons/react/dist/ssr/GearSix";
import { PlugsConnectedIcon } from "@phosphor-icons/react/dist/ssr/PlugsConnected";
import * as stylex from "@stylexjs/stylex";
import { ALL_TOOLS } from "@tuja/agent-harness/all-tools";
import type { Label } from "@tuja/agent-harness/types";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Link, LinkStatus } from "@tuja/next-links/link";
import { Breadcrumb } from "@tuja/ui/components/breadcrumb";
import { Heading } from "@tuja/ui/components/heading";
import { NavGroup } from "@tuja/ui/components/nav-group";
import { NavLink } from "@tuja/ui/components/nav-link";
import { NavList } from "@tuja/ui/components/nav-list";
import {
  NavigationSplitView,
  StackedOnly,
  UnlessStacked,
} from "@tuja/ui/components/navigation-split-view";
import { sidebarEdge } from "@tuja/ui/components/navigation-split-view.stylex";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { row, stack } from "@tuja/ui/primitives/stack.stylex";
import { controlSize } from "@tuja/ui/tokens.stylex";
import { useRouter, useSelectedLayoutSegments } from "next/navigation";
import type { ReactNode } from "react";
import { AgentsLogo } from "#src/pwa/agents-logo.tsx";
import { agentPath } from "./agent-path.ts";
import { PartSkeleton } from "./part-skeleton.tsx";
import { ReviewButton } from "./review-button.tsx";

export interface NavAgent {
  id: string;
  name: Label;
  app: Label;
  isHelper: boolean;
  /** The titles of its pages, by path, such as `tools/research`. A page without one has the name of its last segment. */
  titles: Partial<Record<string, Label>>;
}

function AgentLinks({
  agents,
  currentId,
}: {
  agents: readonly NavAgent[];
  currentId: string | undefined;
}) {
  const locale = useLocale();
  return agents.map(({ id, name, app }) => (
    <NavLink
      key={id}
      href={getLocalePath(agentPath(id), locale)}
      current={id === currentId}
      trailing={app[locale]}
    >
      {name[locale]}
    </NavLink>
  ));
}

/**
 * The frame of the console: the list of agents, and the page of an agent or
 * of one of its parts. On a phone the list is the first page. Each page
 * opens over the one above it in the URL, with a link back to it.
 */
export function ConsoleFrame({
  agents,
  defaultCollapsed,
  children,
}: {
  agents: readonly NavAgent[];
  defaultCollapsed: boolean;
  children: ReactNode;
}) {
  const locale = useLocale();
  const router = useRouter();
  const segments = useSelectedLayoutSegments().map(decodeURIComponent);
  const agentId = segments.at(1);
  const parts = segments.slice(2);
  const title = t({ en: "Agents", zh: "智能体" });
  const agent = agents.find(({ id }) => id === agentId);
  const agentIds = agents.map(({ id }) => id);
  const helpers = agents.filter(({ isHelper }) => isHelper);
  const helpersLabel = t({ en: "Helpers", zh: "小助手" });
  const settings = t({ en: "Settings", zh: "设置" });

  /** The pages from the agent to the page that shows. */
  const trail =
    agent === undefined
      ? []
      : [
          { label: agent.name[locale], path: agentPath(agent.id) },
          ...parts.flatMap((segment, index) => {
            const path = parts.slice(0, index + 1);
            const page = path.join("/");
            if (page === `tools/${ALL_TOOLS.id}`) return [];
            return {
              label: agent.titles[page]?.[locale] ?? segment,
              path: agentPath(agent.id, ...path),
            };
          }),
        ];
  const above =
    agentId === undefined
      ? null
      : (trail.at(-2) ?? { label: title, path: "/" });
  const settingsLinks = (
    <NavList>
      <NavLink
        href={getLocalePath("/connect", locale)}
        icon={<PlugsConnectedIcon weight="bold" />}
      >
        {t({ en: "Connect an app", zh: "接入 app" })}
      </NavLink>
      <NavLink
        href={getLocalePath("/settings", locale)}
        icon={<GearSixIcon weight="bold" />}
      >
        {settings}
      </NavLink>
    </NavList>
  );

  return (
    <NavigationSplitView
      linkComponent={Link}
      linkStatus={LinkStatus}
      skeleton={<PartSkeleton />}
      css={pageColumn.settings}
      replace={(href) => {
        router.replace(href);
      }}
      sidebar={{
        href: getLocalePath("/", locale),
        label: title,
        toggleLabel: t({ en: "Sidebar", zh: "侧边栏" }),
        defaultCollapsed,
        footer: <nav aria-label={settings}>{settingsLinks}</nav>,
        node: (
          <nav aria-label={title} css={stack.item}>
            <div css={[row.tight, sidebarEdge.text]}>
              <AgentsLogo css={styles.logo} />
              <Heading level={1} look="h3">
                {title}
              </Heading>
            </div>
            <NavList>
              <NavGroup>
                <AgentLinks
                  agents={agents.filter(({ isHelper }) => !isHelper)}
                  currentId={agentId ?? agents.at(0)?.id}
                />
              </NavGroup>
              {helpers.length === 0 ? null : (
                <NavGroup label={helpersLabel}>
                  <AgentLinks agents={helpers} currentId={agentId} />
                </NavGroup>
              )}
            </NavList>
            <StackedOnly>{settingsLinks}</StackedOnly>
          </nav>
        ),
        accessory: (
          <StackedOnly>
            <ReviewButton agentIds={agentIds} />
          </StackedOnly>
        ),
      }}
      content={{
        label: agent?.name[locale] ?? title,
        key: [agentId ?? "first", ...parts].join("/"),
        back: above && {
          href: getLocalePath(above.path, locale),
          label: above.label,
        },
        accessory: <ReviewButton agentIds={agentIds} />,
        node: (
          <div css={stack.tight}>
            {parts.length === 0 ? null : (
              <UnlessStacked>
                <Breadcrumb
                  label={t({ en: "Path", zh: "路径" })}
                  linkComponent={Link}
                  items={trail.map(({ label, path }) => ({
                    label,
                    href: getLocalePath(path, locale),
                  }))}
                />
              </UnlessStacked>
            )}
            <div css={stack.group}>{children}</div>
          </div>
        ),
      }}
    />
  );
}

const styles = stylex.create({
  logo: {
    flexShrink: 0,
    inlineSize: controlSize._9,
    blockSize: controlSize._9,
  },
});
