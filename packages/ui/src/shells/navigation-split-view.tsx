"use client";

import * as stylex from "@stylexjs/stylex";
import { useRef, useState } from "react";
import { useLinkSlot } from "../actions/link-provider.tsx";
import { NavViewContext } from "../actions/nav-list-context.tsx";
import { useElement } from "../hooks/use-element.ts";
import { movingMarker } from "../motion/moving-marker.stylex.ts";
import { pageColumn, shellGutter } from "../primitives/page-column.stylex.ts";
import { useIsInSheetBoundary } from "../surfaces/sheet.tsx";
import { StuckContext } from "../surfaces/sticky-control-group.tsx";
import {
  controlHeight,
  layer,
  rhythm,
  safeArea,
  space,
} from "../tokens.stylex.ts";
import { LeavingCopyTaker } from "./leaving-copy-taker.tsx";
import { splitViewQueries } from "./navigation-split-view-layout.stylex.ts";
import {
  SidebarCollapseContext,
  SidebarToggle,
  useSidebarCollapse,
} from "./sidebar-toggle.tsx";
import type { ColumnPage, ColumnPageScroll } from "./split-view/column.tsx";
import { ContentColumn } from "./split-view/content-column.tsx";
import { DetailColumn } from "./split-view/detail-column.tsx";
import { DetailSheet } from "./split-view/detail-sheet.tsx";
import { SidebarColumns } from "./split-view/sidebar-columns.tsx";
import {
  SplitViewContext,
  type SplitViewState,
} from "./split-view/split-view-link.tsx";
import type {
  NavigationSplitViewProps,
  SplitViewBackLink,
} from "./split-view/types.ts";
import { useColumnHistory } from "./split-view/use-column-history.ts";
import { useColumnKeys, useStackFocus } from "./split-view/use-column-keys.ts";
import { useColumnPages } from "./split-view/use-column-pages.ts";
import { useEdgeSwipe } from "./split-view/use-edge-swipe.ts";
import { useKeptRootContent } from "./split-view/use-kept-root-content.ts";
import { SplitViewMarksContext } from "./split-view/use-split-view-shared.ts";
import { useStackHandoff } from "./split-view/use-stack-handoff.ts";
import { useStackOpening } from "./split-view/use-stack-opening.ts";
import { useViewMotion } from "./split-view/use-view-motion.ts";
import { useViewWidthsReached } from "./split-view/use-view-widths-reached.ts";
import { viewFrameStyles } from "./split-view/view-frame.stylex.ts";
import type { SplitViewMarks } from "./split-view-motion/types.ts";
import { useIsInTabView } from "./tab-view.tsx";
import {
  useTabViewSidebarNav,
  type TabViewSidebarNav,
} from "./use-tab-view-sidebar-nav.ts";

export { SplitViewLink } from "./split-view/split-view-link.tsx";
export { StackedOnly, UnlessStacked } from "./split-view/stacked-only.tsx";
export type {
  NavigationSplitViewColumn,
  NavigationSplitViewDetail,
  NavigationSplitViewSidebar,
  SplitViewBackLink,
  SplitViewColumnState,
  SplitViewLinkProps,
} from "./split-view/types.ts";
export { useSplitViewColumn } from "./split-view/use-split-view-column.ts";
export {
  useSplitViewShared,
  type SplitViewSharedOptions,
} from "./split-view/use-split-view-shared.ts";

/**
 * Three columns side by side, from edge to edge of the screen: a list, the
 * content that a row of the list opens, and a detail of what is picked in the
 * content. The content has round corners beside the sidebar fill. The consumer
 * decides what is picked, normally from the URL, and passes the columns that
 * show it.
 *
 * The view fits its columns to the width it gets, not to the screen's width.
 * From 48rem, the list is the sidebar beside the content. Below that, the list
 * is the first page of a stack and fills the view: `sidebar.href` is its URL, a
 * row pushes the content in over it, and the `back` of the content goes back to
 * it. So a URL whose content has a `back` opens on the content, and a URL whose
 * content has none opens on the list. The `back` of the content shows only
 * while the view is stacked.
 *
 * A screen has one sidebar. In a `TabView`, the sidebar of the view shows the
 * destinations of the `TabView` above the list, and the `TabView` shows no
 * sidebar of its own. Below 48rem the `TabView` keeps its destinations in its
 * rail of icons or its tab bar. When the user collapses the sidebar of the
 * `TabView` to that rail, the view is a stack at every width. The content keeps
 * the composition that it has beside the sidebar, and it shows its `back`, also
 * beside a detail. The content of the list's URL stays on the screen with a
 * `back` to the list. The list is then a page, in the page column of a list, as
 * it is below 48rem.
 *
 * Outside a `TabView`, the view paints the sidebar fill itself, and the sidebar
 * takes a `header` and a `footer`. With a `toggleLabel`, the sidebar has a
 * button that collapses it, at the end of its top line, after the `header`.
 * When the user collapses it, the sidebar goes out toward the inline start of
 * the view and the content takes its room. The button moves along the same line
 * to the start of the view, keeps focus, and stays there while the content
 * scrolls under it. When the page column starts under the button, the content
 * starts below it. The sidebar comes back the same way.
 *
 * A detail that fits beside the content is a column. Otherwise it is a sheet
 * over the content. In a `TabView` narrower than 72rem, the sidebar gives way
 * while the detail column shows, and the `TabView` shows its rail of icons.
 * Outside a `TabView`, the sidebar always gives way to the detail column. A
 * change of the composition keeps each column and its scroll.
 *
 * The page scrolls the content, so that the browser can shrink its bars while
 * the page scrolls, and each page of the content keeps its own scroll. The
 * sidebar and the detail beside the content stay on the screen at the height of
 * the screen, and each scrolls in its own box. The view fills the screen unless
 * it is in a `SheetBoundary`. In a `SheetBoundary`, each column scrolls in its
 * own box. Outside a `TabView` and a `SheetBoundary`, the content column is the
 * `<main>` landmark. A key that scrolls, pressed while nothing has focus,
 * scrolls the content, as it would scroll the page.
 *
 * For a screen with no list, use `NavigationStack`.
 *
 * The content sits in the page column, centred in the content column. A named
 * width in `css`, such as `pageColumn.settings`, sets that width. Without one,
 * the content spans its column. The detail and the sidebar always span their
 * columns.
 *
 * History: a column link (`SplitViewLink`) that opens a column deeper than the
 * columns showing pushes an entry. A column link that changes what a column
 * already shows replaces the entry, so that Back still removes one column at a
 * time. Removing a column (its back link, the close button, Esc, ← or a
 * dismissed sheet) goes back one entry when that entry is the column under it.
 * Otherwise it replaces the entry with the `back` URL, such as after a reload.
 * So removing a column never leaves an entry that Back must step through.
 *
 * With a `linkStatus`, a `NavLink` or a `ListRow` marks its link current at
 * once, and a stacked view opens the destination at once. If the screen takes
 * more than a moment, the content column shows `skeleton` while the old content
 * stays mounted and hidden, and the new content then fades in. With Next, pass
 * it together with the matching `Link` as `linkComponent`. It also says that the
 * router owns the content: `content.node` shows the page of the current URL,
 * whatever its key. So the view keeps no page of it under the new one, and a
 * page that leaves shows a copy of its DOM, with no ids and out of reach of
 * focus. With `null`, the view keeps the real pages. A detail needs `null`,
 * because its column keeps the real page that leaves, and a page that the
 * router owns would show the new URL while it leaves.
 *
 * Keys work unless focus is in a field, a sheet or a dialog. Esc and ← remove
 * the detail. With no detail they do nothing, because a key must not leave a
 * screen: the back link and the browser's Back do that. J and K move focus to
 * the next and the previous column link in the column that has focus, and Enter
 * and → follow it. A view in a `SheetBoundary` takes keys only while focus is
 * in it.
 *
 * Motion follows the URL, after the first paint. A deeper column page springs
 * in over the page it leaves, which drifts back and dims, and a shallower one
 * springs back out. This also holds in the content column beside the sidebar.
 * Another page of the same depth cross-fades. A detail slides in beside the
 * content, and the Shared elements (`useSplitViewShared`) fly between their
 * forms. What the content shows moves to its new place in the narrower or
 * wider column. A box that keeps its size moves as one, the boxes inside a box
 * that changes its size move by the same rule, and text that wraps again
 * changes at once. A detail in a sheet grows out of the link in the content
 * that opens it, a column link or a plain one, and shrinks back into it. Where
 * the content is stacked, a drag from its start edge goes back. A navigation
 * in the middle of a motion starts from where the motion is. Under reduced
 * motion, each change is a short cross-fade.
 *
 * The Shared elements fly only for a navigation that the view starts, such as
 * from a column link or a back link, and for the browser's Back and Forward.
 * Another navigation, such as a `router.push` after a form, moves only the
 * columns, the pages and the boxes of the content.
 */
export function NavigationSplitView({
  sidebar,
  content: givenContent,
  detail,
  linkComponent: ownLinkComponent,
  linkStatus,
  skeleton,
  replace = replaceLocation,
  css,
}: NavigationSplitViewProps) {
  const linkComponent = useLinkSlot(ownLinkComponent);
  const [view, setView] = useElement<HTMLElement>();
  const [layer, setLayer] = useElement<HTMLElement>();
  const [marks] = useState<SplitViewMarks>(() => new Map());
  const widthsReached = useViewWidthsReached(view);
  const isRouted = linkStatus !== null;
  const hasSidebar = sidebar != null;
  const isInTabView = useIsInTabView();
  const tabViewNav = useTabViewSidebarNav();
  // The rail of icons of a `TabView` has no place for the list, so the list is
  // the first page of the stack, as it is below 48rem.
  const isStackedByRail = hasSidebar && tabViewNav?.isCollapsed === true;
  const fitsFullSidebar = isStackedByRail
    ? false
    : widthsReached === null
      ? null
      : widthsReached >= 2;
  const detailBeside = widthsReached === null ? null : widthsReached >= 3;
  const { content, leave: leaveKeptContent } = useKeptRootContent({
    sidebar,
    content: givenContent,
    isStackedByRail,
    widthsReached,
  });
  const ownToggleLabel = tabViewNav === null ? sidebar?.toggleLabel : undefined;
  const { isCollapsed: isOwnCollapsed, scope } = useSidebarCollapse(
    ownToggleLabel !== undefined,
    sidebar?.defaultCollapsed,
  );
  const [isContentUnderToggle, setIsContentUnderToggle] = useState(false);
  const isAloneToggle = ownToggleLabel !== undefined && isOwnCollapsed;
  const [sidebarPress, setSidebarPress] = useState<{
    id: number;
    to: "in" | "out";
  } | null>(null);
  const collapseScope =
    ownToggleLabel === undefined || scope === null
      ? scope
      : {
          ...scope,
          write(isCollapsed: boolean) {
            setSidebarPress((last) => ({
              id: (last?.id ?? 0) + 1,
              to: isCollapsed ? "out" : "in",
            }));
            scope.write(isCollapsed);
          },
        };
  const isContained = useIsInSheetBoundary();
  const fillsScreen = !isInTabView && !isContained;
  const pageScroll: ColumnPageScroll = isContained ? "never" : "always";
  const sidebarPageScroll: ColumnPageScroll = isContained ? "never" : "stacked";
  const isPageSidebar = fitsFullSidebar === false;
  const asSheet = detail != null && detailBeside === false;
  const detailColumn = asSheet ? null : (detail ?? null);
  const hasDetailColumn = detailColumn !== null;
  const deepest = detail ?? content;
  const deepestBack = deepest.back ?? null;
  const {
    opening,
    setOpening,
    tabOpening,
    opensStackRoot,
    opensContent,
    waiting,
    revealing,
    onAnimationEnd,
    replaceWaiting,
    isAtStackRoot,
    depth,
    showsStackRoot,
    wasDepth,
    depthChange,
  } = useStackOpening({ sidebar, content, linkStatus, replace });
  const {
    motion,
    setSettled,
    pages,
    details,
    goneDetail,
    enter,
    isSidebarMoving,
  } = useColumnPages({
    content,
    detail,
    detailColumn,
    isRouted,
    hasSidebar,
    waiting,
    opensContent,
    tabOpening,
    wasDepth,
    depth,
    depthChange,
    sidebarPress:
      tabViewNav === null ? sidebarPress : (tabViewNav.press ?? null),
  });
  const ownToggle =
    ownToggleLabel === undefined ? null : (
      <span
        data-split-view-toggle=""
        css={[ownSidebarStyles.toggle, isAloneToggle && ownSidebarStyles.alone]}
      >
        <StuckContext
          value={
            isAloneToggle &&
            // The content moves under the button while the sidebar goes.
            ((isContentUnderToggle && !isSidebarMoving) ||
              content.flush === true)
          }
        >
          <SidebarToggle label={ownToggleLabel} />
        </StuckContext>
      </span>
    );
  const ownNav: TabViewSidebarNav | null =
    tabViewNav !== null || sidebar == null
      ? null
      : {
          isCollapsed: isAloneToggle,
          top:
            sidebar.header == null && ownToggle === null ? null : (
              <div css={ownSidebarStyles.top}>
                <div css={ownSidebarStyles.header}>{sidebar.header}</div>
                {ownToggle === null ? null : (
                  <span
                    aria-hidden
                    data-split-view-toggle-room=""
                    css={ownSidebarStyles.toggleRoom}
                  />
                )}
              </div>
            ),
          bottom:
            sidebar.footer == null ? null : (
              <div css={ownSidebarStyles.bottom}>{sidebar.footer}</div>
            ),
        };
  const sidebarNav = tabViewNav ?? ownNav;
  const { motionRef, pageScrollRef, leavingCopyRef, capture, pageScrolls } =
    useViewMotion({
      view,
      layer,
      marks,
      motion,
      setSettled,
      showsStackRoot,
      contentKey: content.key,
      isRouted,
      opensContent,
      opensStackRoot,
      tabOpening,
      viewShift: tabViewNav?.pressShift,
      onSidebarSlide: tabViewNav?.follow,
    });
  const {
    takeOff: takeOffInHistory,
    follow,
    pressedRef,
  } = useColumnHistory({
    content,
    detail,
    deepestKey: deepest.key,
    deepestBackHref: deepestBack?.href,
    isRouted,
    capture,
    replace,
    replaceWaiting,
  });
  const takeOff = (href: string) => {
    if (leaveKeptContent(href)) capture(href);
    else takeOffInHistory(href);
  };

  useStackFocus(
    view,
    hasDetailColumn ? "detail" : showsStackRoot ? "sidebar" : "content",
    (hasDetailColumn ? detailColumn.key : content.key) ?? null,
  );
  useColumnKeys(view, detail?.back ?? null, takeOff, isContained);
  const swipedAtRef = useRef(Number.NEGATIVE_INFINITY);
  useEdgeSwipe(view, motionRef, pageScrollRef, content.back ?? null, (href) => {
    swipedAtRef.current = performance.now();
    takeOff(href);
  });
  useStackHandoff({
    view,
    isStackScreen: !hasSidebar && detail == null,
    content,
    copyRef: leavingCopyRef,
    swipedAtRef,
    enter,
  });

  const viewState: SplitViewState = {
    linkComponent,
    linkStatus,
    setOpening,
    follow,
  };
  const closeOf = (back: SplitViewBackLink | null | undefined) =>
    back == null
      ? null
      : () => {
          takeOff(back.href);
        };

  const contentPages: ColumnPage[] = [
    ...(pages.under === null
      ? []
      : [{ ...pages.under, role: "under" as const }]),
    { key: content.key ?? "", column: content, role: "current" },
    ...(pages.leaving === null
      ? []
      : [{ ...pages.leaving, role: "leaving" as const }]),
  ];
  const shownDetail = detailColumn ?? goneDetail?.column ?? null;
  const detailPages: ColumnPage[] =
    shownDetail === null
      ? []
      : [
          { key: shownDetail.key ?? "", column: shownDetail, role: "current" },
          ...(details?.leaving == null
            ? []
            : [{ ...details.leaving, role: "leaving" as const }]),
        ];

  const leavingPage = pages.leaving;
  const leavingCopyKey =
    leavingPage === null ||
    leavingPage.leftAs === "skeleton" ||
    (leavingPage.leftAs === "blank" && fitsFullSidebar === false)
      ? null
      : leavingPage.key;

  return (
    <SidebarCollapseContext value={collapseScope}>
      <SplitViewContext value={viewState}>
        <NavViewContext
          value={{ pendingHref: opening, isPage: isPageSidebar && hasSidebar }}
        >
          <SplitViewMarksContext value={marks}>
            <div
              ref={setView}
              data-split-view=""
              data-split-view-stacked={isStackedByRail ? "" : undefined}
              css={[
                viewFrameStyles.view,
                shellGutter.start,
                isStackedByRail
                  ? viewFrameStyles.sidebarStacked
                  : viewFrameStyles.sidebarBeside,
                isContained && viewFrameStyles.viewContained,
                movingMarker,
                hasSidebar && pageColumn.wide,
                ownNav !== null && viewFrameStyles.canvas,
                css,
              ]}
            >
              {isRouted ? (
                <LeavingCopyTaker
                  view={view}
                  pageKey={content.key ?? ""}
                  copyKey={leavingCopyKey}
                  copyRef={leavingCopyRef}
                />
              ) : null}
              <div
                css={[
                  viewFrameStyles.columns,
                  isContained && viewFrameStyles.columnsContained,
                  !isInTabView && viewFrameStyles.columnsWithoutBar,
                  hasSidebar &&
                    (!hasDetailColumn || isStackedByRail) &&
                    viewFrameStyles.stackedBelowSidebar,
                ]}
              >
                {hasSidebar ? (
                  <SidebarColumns
                    sidebar={sidebar}
                    nav={sidebarNav}
                    toggle={ownToggle}
                    isStackedByRail={isStackedByRail}
                    showsStackRoot={showsStackRoot}
                    fitsFullSidebar={fitsFullSidebar}
                    hasDetailColumn={hasDetailColumn}
                    isInTabView={isInTabView}
                    pageScrolls={pageScrolls && isPageSidebar}
                    pageScroll={sidebarPageScroll}
                    sticks={!isContained}
                  />
                ) : null}
                <ContentColumn
                  content={content}
                  sidebar={sidebar}
                  as={fillsScreen ? "main" : "section"}
                  pages={contentPages}
                  pageScrolls={pageScrolls}
                  pageScroll={pageScroll}
                  isShown={!isAtStackRoot || fitsFullSidebar !== false}
                  close={closeOf(content.back)}
                  onUnderToggle={
                    isAloneToggle && !hasDetailColumn && content.flush !== true
                      ? setIsContentUnderToggle
                      : null
                  }
                  hasSidebar={hasSidebar}
                  isStackedByRail={isStackedByRail}
                  besideFill={
                    isInTabView
                      ? "rail"
                      : ownNav !== null &&
                          !ownNav.isCollapsed &&
                          !hasDetailColumn
                        ? "sidebar"
                        : null
                  }
                  showsStackRoot={showsStackRoot}
                  depth={depth}
                  isRouted={isRouted}
                  skeleton={skeleton}
                  waiting={waiting}
                  revealing={revealing}
                  opensContent={opensContent}
                  onAnimationEnd={onAnimationEnd}
                  copyRef={leavingCopyRef}
                  onTakeOff={takeOff}
                />
                {shownDetail === null ? null : (
                  <DetailColumn
                    detail={shownDetail}
                    pages={detailPages}
                    sticks={!isContained}
                    isLeaving={detailColumn === null}
                    close={
                      detailColumn === null ? null : closeOf(shownDetail.back)
                    }
                    onTakeOff={takeOff}
                  />
                )}
              </div>
              <div
                ref={setLayer}
                aria-hidden
                inert
                css={viewFrameStyles.flights}
              />
            </div>
            <DetailSheet
              detail={asSheet ? detail : null}
              view={view}
              pressedRef={pressedRef}
              onTakeOff={takeOff}
            />
          </SplitViewMarksContext>
        </NavViewContext>
      </SplitViewContext>
    </SidebarCollapseContext>
  );
}

const ownSidebarStyles = stylex.create({
  // The `header` and, at its end, the room of the button that collapses the
  // sidebar.
  top: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: rhythm.tight,
    minInlineSize: 0,
    marginBlockEnd: rhythm.item,
  },
  header: {
    minInlineSize: 0,
  },
  toggleRoom: {
    display: {
      default: "none",
      [splitViewQueries.contentBesideSidebar]: "block",
    },
    flexShrink: 0,
    inlineSize: controlHeight.sm,
    blockSize: controlHeight.sm,
    marginInlineStart: "auto",
  },
  // The button shows only where the sidebar shows beside the content. It is
  // not in the line of the `header`, which is in the box that scrolls the
  // list, and that box clips. The button leaves the sidebar on its way to the
  // start of the view, so it is in the sidebar itself, over its room at the
  // end of the line. The insets are the paddings of the top of the sidebar.
  toggle: {
    position: "absolute",
    insetBlockStart: `calc(${space._2} + ${safeArea.blockStart})`,
    insetInlineEnd: space._2,
    zIndex: layer.raised,
    display: {
      default: "none",
      [splitViewQueries.contentBesideSidebar]: "inline-flex",
    },
  },
  // In a collapsed sidebar, which is hidden, only the button shows, at the
  // start of the line.
  alone: {
    insetInlineStart: `calc(${space._2} + env(safe-area-inset-left))`,
    insetInlineEnd: "auto",
    visibility: "visible",
  },
  bottom: {
    marginBlockStart: "auto",
    paddingBlockStart: rhythm.tight,
  },
});

function replaceLocation(href: string) {
  window.location.replace(href);
}
