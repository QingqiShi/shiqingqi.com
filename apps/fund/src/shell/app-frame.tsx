"use client";

import { BinocularsIcon } from "@phosphor-icons/react/dist/ssr/Binoculars";
import { ChartLineUpIcon } from "@phosphor-icons/react/dist/ssr/ChartLineUp";
import { GearSixIcon } from "@phosphor-icons/react/dist/ssr/GearSix";
import { UserCircleIcon } from "@phosphor-icons/react/dist/ssr/UserCircle";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Link, LinkStatus } from "@tuja/next-links/link";
import { Button } from "@tuja/ui/components/button";
import {
  TabView,
  TabViewBrand,
  TabViewIconsOnly,
  TabViewLabelsOnly,
  TabViewLink,
  type TabViewLinkProps,
} from "@tuja/ui/components/tab-view";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { controlSize } from "@tuja/ui/tokens.stylex";
import type { ReactElement, ReactNode } from "react";
import { FundLogo } from "#src/pwa/fund-logo.tsx";
import { FundSkeleton } from "./fund-skeleton.tsx";
import { ManagerSkeleton } from "./manager-skeleton.tsx";
import {
  currentDestination,
  DESTINATIONS,
  SETTINGS,
  type Destination,
} from "./next-trail.ts";
import { ScreenSkeleton } from "./screen-skeleton.tsx";
import { usePageName } from "./use-page-name.ts";
import { TrailProvider, useTrailOfVisit } from "./use-trail.ts";

const ICONS = {
  "/": ChartLineUpIcon,
  "/research": BinocularsIcon,
  "/manager": UserCircleIcon,
} satisfies Record<Destination, unknown>;

function TabLink(props: TabViewLinkProps) {
  return <Link {...props} prefetchOnIntent />;
}

function skeletonOf(path: Destination, title: string): ReactElement {
  switch (path) {
    case "/":
      return <FundSkeleton />;
    case "/research":
      return <ScreenSkeleton title={title} />;
    case "/manager":
      return <ManagerSkeleton />;
  }
}

/** The link to Settings at the end of the sidebar and of the rail. Below 34rem, the gear on the first page takes its place. */
function SettingsLink({ current }: { current: boolean }) {
  const label = usePageName()(SETTINGS);
  const shared = {
    href: getLocalePath(SETTINGS, useLocale()),
    linkComponent: TabViewLink,
    look: "ghost",
    size: "sm",
    isActive: current,
    icon: <GearSixIcon weight="bold" />,
  } as const;
  return (
    <>
      <TabViewLabelsOnly>
        <Button {...shared}>{label}</Button>
      </TabViewLabelsOnly>
      <TabViewIconsOnly>
        <Button {...shared} aria-label={label} />
      </TabViewIconsOnly>
    </>
  );
}

/**
 * The frame of every signed-in page. It links to the three places of the
 * fund: in the rail or the sidebar from 34rem wide, with Settings at its
 * end, and in the tab bar below that.
 */
export function AppFrame({
  defaultCollapsed,
  children,
}: {
  /** True when the visitor collapsed the sidebar, as the cookie that `TabView` keeps says. */
  defaultCollapsed: boolean;
  children: ReactNode;
}) {
  const locale = useLocale();
  const trail = useTrailOfVisit();
  const current = currentDestination(trail);
  const nameOf = usePageName();
  const appName = t({ en: "Paper Fund", zh: "模拟基金" });

  return (
    <TabView
      label={appName}
      sidebarToggleLabel={t({ en: "Sidebar", zh: "侧边栏" })}
      linkComponent={TabLink}
      linkStatus={LinkStatus}
      fallbackSkeleton={<ScreenSkeleton />}
      defaultCollapsed={defaultCollapsed}
      css={pageColumn.list}
      header={
        <TabViewBrand
          name={appName}
          detail={t({ en: "AI portfolio manager", zh: "AI 投资组合经理" })}
          mark={<FundLogo css={styles.logo} />}
        />
      }
      footer={<SettingsLink current={current === null} />}
      items={DESTINATIONS.map((path) => ({
        label: nameOf(path),
        icon: ICONS[path],
        skeleton: skeletonOf(path, nameOf(path)),
        href: getLocalePath(path, locale),
        current: path === current,
      }))}
    >
      <TrailProvider value={trail}>{children}</TrailProvider>
    </TabView>
  );
}

const styles = stylex.create({
  logo: {
    inlineSize: controlSize._9,
    blockSize: controlSize._9,
  },
});
