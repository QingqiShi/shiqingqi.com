"use client";

import * as stylex from "@stylexjs/stylex";
import type { UseSuspenseInfiniteQueryResult } from "@tanstack/react-query";
import { t } from "@tuja/i18n";
import { pointer } from "@tuja/ui/breakpoints.stylex";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { useSplitViewColumn } from "@tuja/ui/components/navigation-split-view";
import { Skeleton } from "@tuja/ui/components/skeleton";
import { layer } from "@tuja/ui/tokens.stylex";
import { useState } from "react";
import { Grid as WindowGrid, type CellComponentProps } from "react-window";
import { Grid } from "./grid.tsx";
import { MediaCard } from "./media-card";
import type { MediaListItem } from "./types.ts";
import { useGridTracks, type GridTracks } from "./use-grid-tracks.ts";
import { useViewportHeight } from "./use-viewport-height";

const POSTER_ASPECT = 2 / 3;

interface MediaGridProps {
  queryResult: UseSuspenseInfiniteQueryResult<MediaListItem[]>;
  /** Identifies the result set. A new one starts the grid over. */
  resultsKey: string;
  /**
   * Card count to render on the first pass, for hydration. Owned by the caller
   * so it survives this component being unmounted by the view toggle — see the
   * note at its declaration in `MediaList`.
   */
  initialItemCount: number;
  notFoundLabel: string;
}

export function MediaGrid({
  queryResult,
  resultsKey,
  initialItemCount,
  notFoundLabel,
}: MediaGridProps) {
  const [grid, setGrid] = useState<HTMLDivElement | null>(null);
  const tracks = useGridTracks(grid);
  const items = queryResult.data;

  if (!items.length) {
    return <EmptyState icon="🙉" title={notFoundLabel} />;
  }

  // The server does not know the width, so a CSS grid lays out the first
  // cards. Once the grid is measured, it renders no cards but stays in place
  // to keep measuring its columns, and the virtualized grid takes over.
  return (
    <div css={styles.root}>
      <Grid ref={setGrid}>
        {tracks === null &&
          items
            .slice(0, initialItemCount)
            .map((media, index) => (
              <MediaCard
                key={media.id}
                media={media}
                allowFollow={index < 20}
              />
            ))}
      </Grid>
      {tracks !== null && (
        <VirtualMediaGrid
          key={resultsKey}
          queryResult={queryResult}
          tracks={tracks}
        />
      )}
    </div>
  );
}

interface VirtualMediaGridProps {
  queryResult: UseSuspenseInfiniteQueryResult<MediaListItem[]>;
  tracks: GridTracks;
}

function VirtualMediaGrid({ queryResult, tracks }: VirtualMediaGridProps) {
  const {
    data: items,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = queryResult;
  const { columnCount, columnWidth, gap } = tracks;
  const viewportHeight = useViewportHeight();
  // The grid scrolls with the split view's column, or with the page on a phone.
  const scroller = useSplitViewColumn()?.scroller ?? null;

  const rowCount = Math.ceil(items.length / columnCount);
  const rowHeight = columnWidth / POSTER_ASPECT + gap;
  const rowsPerViewport = Math.ceil(viewportHeight / rowHeight);

  return (
    <WindowGrid
      cellComponent={MediaCell}
      cellProps={{ items, columnCount, columnWidth, hasNextPage }}
      columnCount={columnCount}
      columnKey={columnKey}
      columnWidth={(index) =>
        index === columnCount - 1 ? columnWidth : columnWidth + gap
      }
      onCellsRendered={({ rowStopIndex }) => {
        // Guard on `isFetchingNextPage`, not `isFetching`, which is also true
        // during the background refetch when `staleTime` lapses.
        if (
          hasNextPage &&
          !isFetchingNextPage &&
          rowStopIndex >= rowCount - rowsPerViewport
        ) {
          void fetchNextPage();
        }
      }}
      overscanCount={rowsPerViewport}
      // The extra row shows that more titles are loading.
      rowCount={hasNextPage ? rowCount + 1 : rowCount}
      rowHeight={rowHeight}
      rowKey={rowKey}
      scrollElement={scroller ?? "window"}
      // A hovered card grows past the grid, and no gap follows the last row.
      style={{ overflow: "visible", marginBlockEnd: -gap }}
    />
  );
}

interface MediaCellProps {
  items: MediaListItem[];
  columnCount: number;
  columnWidth: number;
  hasNextPage: boolean;
}

function MediaCell({
  ariaAttributes,
  columnIndex,
  rowIndex,
  style,
  items,
  columnCount,
  columnWidth,
  hasNextPage,
}: CellComponentProps<MediaCellProps>) {
  const index = rowIndex * columnCount + columnIndex;
  const media = items.at(index);
  if (media !== undefined) {
    return (
      <div {...ariaAttributes} {...stylex.props(styles.cell)} style={style}>
        <div css={styles.card(columnWidth)}>
          <MediaCard media={media} allowFollow={index < 20} />
        </div>
      </div>
    );
  }
  if (!hasNextPage) return null;
  return (
    <div
      {...ariaAttributes}
      aria-busy
      aria-label={
        index === items.length
          ? t({ en: "Loading more titles", zh: "正在加载更多" })
          : undefined
      }
      style={style}
    >
      <Skeleton
        width={columnWidth}
        aspect={POSTER_ASPECT}
        shape="control"
        delay={columnIndex * 100}
      />
    </div>
  );
}

type CellKeyArgs = {
  data: MediaCellProps;
  rowIndex: number;
};

function rowKey({ data, rowIndex }: CellKeyArgs) {
  return data.items.at(rowIndex * data.columnCount)?.id ?? "loading";
}

function columnKey({
  data,
  rowIndex,
  columnIndex,
}: CellKeyArgs & { columnIndex: number }) {
  return (
    data.items.at(rowIndex * data.columnCount + columnIndex)?.id ??
    `empty-${columnIndex.toString()}`
  );
}

const styles = stylex.create({
  // The cells have widths in px, and these must not keep the page from shrinking.
  root: {
    contain: "inline-size",
  },
  cell: {
    zIndex: {
      ":hover": { default: null, [pointer.canHover]: layer.content },
    },
  },
  card: (width: number) => ({
    width,
  }),
});
