"use client";

import { use, type ReactNode } from "react";
import {
  EffectAttachmentContext,
  EffectContainedContext,
} from "../../effect-layer/effect-attachment-context.ts";
import { VIEWPORT_BOTTOM_ATTACHMENT } from "../../effect-layer/resolve-attachment.ts";
import { pageColumn } from "../../primitives/page-column.stylex.ts";
import type { TabViewSidebarNav } from "../use-tab-view-sidebar-nav.ts";
import { cornerStyles } from "./column-corner.stylex.ts";
import { contentStyles, stackStyles } from "./column.stylex.ts";
import { Column, type ColumnPageScroll } from "./column.tsx";
import { sidebarStyles } from "./sidebar.stylex.ts";
import type { NavigationSplitViewSidebar } from "./types.ts";

/**
 * The list of a view. Beside the content it is the sidebar: it has the sidebar
 * fill, and it draws `nav` around its node. Where it does not fit there, it
 * is the first page of the stack, with the fill of the content.
 *
 * @internal
 */
export function SidebarColumns({
  sidebar,
  nav,
  toggle,
  isStackedByRail,
  showsStackRoot,
  fitsFullSidebar,
  hasDetailColumn,
  isInTabView,
  pageScrolls,
  pageScroll,
  sticks,
}: {
  sidebar: NavigationSplitViewSidebar;
  /** What the sidebar draws around its node, and whether it is collapsed. */
  nav: TabViewSidebarNav | null;
  /** The view's own button that collapses the sidebar, or null. */
  toggle: ReactNode;
  /**
   * Whether the list is a page at each width, because the enclosing
   * `TabView` shows its rail of icons. Its rows then stay in the page column of a list.
   */
  isStackedByRail: boolean;
  showsStackRoot: boolean;
  fitsFullSidebar: boolean | null;
  hasDetailColumn: boolean;
  isInTabView: boolean;
  pageScrolls: boolean;
  pageScroll: ColumnPageScroll;
  /** Whether the page scrolls the content, and the sidebar beside it stays on the screen. */
  sticks: boolean;
}) {
  const isCollapsed = nav !== null && nav.isCollapsed;
  // In a `TabView`, the rail of that view takes the place of a collapsed
  // sidebar. Outside one, a collapsed sidebar keeps its box and its `header`,
  // and shows only its button, so that the motion can show it on its way.
  const isButtonOnly = isCollapsed && !isInTabView;
  // In a `TabView`, the list stays beside a detail where all of them fit, and
  // the rail of that view holds the destinations where they do not.
  const staysBesideDetail = hasDetailColumn && isInTabView;
  const carriesNav =
    nav !== null &&
    (!isCollapsed || isButtonOnly) &&
    (!hasDetailColumn || isInTabView);
  // Outside a `TabView`, the `header` is the sidebar's own, and it shows above
  // the list also where the list is a page.
  const ownsHeader = carriesNav && !isInTabView && nav.top != null;
  // The `footer` is the sidebar's own too, and it shows under the list also
  // where the list is a page: a phone has no other place for its controls.
  const ownsFooter = carriesNav && !isInTabView && nav.bottom !== null;
  // A sidebar that stays on the screen beside the content fixes its footer to
  // the bottom of the viewport (`sidebarStyles.footerSlot`).
  const fixesFooter = sticks && carriesNav && nav.bottom !== null;
  return (
    <Column
      column="sidebar"
      collapses={
        toggle === null ? undefined : isButtonOnly ? "collapsed" : "shown"
      }
      header={toggle}
      carriesNav={
        carriesNav ? (hasDetailColumn ? "wide" : "always") : undefined
      }
      chrome={
        carriesNav
          ? {
              start: (
                <div
                  css={[
                    stackStyles.sidebarHeader,
                    ownsHeader && stackStyles.sidebarHeaderOnPage,
                    ownsHeader && stackStyles.sidebarGutters,
                  ]}
                >
                  {nav.top}
                </div>
              ),
              end:
                nav.bottom === null ? null : (
                  <div
                    css={[
                      stackStyles.sidebarFooter,
                      !isInTabView && stackStyles.sidebarFooterOwn,
                      ownsFooter && stackStyles.sidebarFooterOnPage,
                      ownsFooter && stackStyles.sidebarGutters,
                    ]}
                  >
                    <FooterAttachment
                      isFixed={fixesFooter && fitsFullSidebar === true}
                    >
                      {nav.bottom}
                    </FooterAttachment>
                  </div>
                ),
            }
          : undefined
      }
      top={carriesNav && nav.list != null ? () => nav.list : undefined}
      endChromeCss={fixesFooter && sidebarStyles.footerSlot}
      scrollerCss={fixesFooter && sidebarStyles.scrollerAboveFooter}
      pageScrolls={pageScrolls}
      pageScroll={pageScroll}
      sticks={sticks}
      isShown={showsStackRoot || fitsFullSidebar !== false}
      label={sidebar.label}
      presentation={fitsFullSidebar !== true ? "page" : "column"}
      pages={[
        {
          key: sidebar.key ?? "",
          role: "current",
          stack: showsStackRoot ? "root" : "under",
          column: sidebar,
        },
      ]}
      close={null}
      css={[
        sidebarStyles.base,
        sidebarStyles.full,
        hasDetailColumn && !staysBesideDetail
          ? sidebarStyles.hidden
          : sidebarStyles.fullBesideContent,
        sidebarStyles.onCanvas,
        stackStyles.sidebar,
        showsStackRoot
          ? stackStyles.sidebarRoot
          : [sidebarStyles.fullBesideContent, stackStyles.sidebarUnder],
        sticks &&
          (showsStackRoot
            ? sidebarStyles.sticksAtRoot
            : sidebarStyles.sticksUnder),
        isButtonOnly && [
          sidebarStyles.buttonOnly,
          showsStackRoot
            ? sidebarStyles.buttonOnlyAtRoot
            : sidebarStyles.buttonOnlyUnder,
        ],
      ]}
      cornersCss={isInTabView ? cornerStyles.pageBesideRail : undefined}
      contentCss={[
        sidebarStyles.fullContent,
        stackStyles.sidebarContent,
        stackStyles.sidebarGutters,
        ownsHeader && stackStyles.sidebarContentUnderHeader,
        ownsFooter && stackStyles.sidebarContentAboveFooter,
        isStackedByRail && [pageColumn.list, contentStyles.inPageColumn],
      ]}
      awayCss={[
        staysBesideDetail && sidebarStyles.awayBesideDetail,
        hasDetailColumn && !isInTabView && sidebarStyles.awayBesideDetailAlways,
      ]}
    />
  );
}

/**
 * The Effect attachment of the footer: the bottom edge of the viewport while the
 * footer is fixed there, or else the attachment around it. The footer stays
 * mounted when that changes.
 */
function FooterAttachment({
  isFixed,
  children,
}: {
  isFixed: boolean;
  children: ReactNode;
}) {
  const around = use(EffectAttachmentContext);
  const isContained = use(EffectContainedContext);
  return (
    <EffectAttachmentContext
      value={isFixed && !isContained ? VIEWPORT_BOTTOM_ATTACHMENT : around}
    >
      {children}
    </EffectAttachmentContext>
  );
}
