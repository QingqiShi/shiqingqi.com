"use client";

import * as stylex from "@stylexjs/stylex";
import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { breakpoints } from "@tuja/ui/breakpoints.stylex";
import dynamic from "next/dynamic";
import { Suspense, useDeferredValue, useState } from "react";
import { useMediaFilters } from "#src/movie-database/browse/filters/use-media-filters.ts";
import { MediaGrid } from "#src/movie-database/media-grid.tsx";
import { mediaListQuery } from "#src/movie-database/tmdb/queries/media-list-query.ts";

// The grid is the default view, and LyteNyte plus its two stylesheets add a lot
// of bytes for a mode that most users never open. The table loads on demand
// but is still server-rendered, so a shared `?view=table` link paints the
// table and not a blank space.
const MediaTable = dynamic(() =>
  import("#src/movie-database/browse/table/media-table.tsx").then(
    (mod) => mod.MediaTable,
  ),
);

interface MediaListProps {
  initialPage: number;
}

export function MediaList({ initialPage }: MediaListProps) {
  const locale = useLocale();
  const { genres, matchMode, sort, mediaType, view } = useMediaFilters();

  // Use deferred value to prevent re-suspending when the genre changes
  const deferredGenre = useDeferredValue(genres);
  const deferredMatchMode = useDeferredValue(matchMode);
  const deferredSort = useDeferredValue(sort);
  const deferredMediaType = useDeferredValue(mediaType);

  const tmdbQueryOptions = mediaListQuery({
    type: deferredMediaType,
    page: initialPage,
    language: locale,
    genres: deferredGenre,
    matchMode: deferredMatchMode,
    sort: deferredSort,
  });

  const queryResult = useSuspenseInfiniteQuery(tmdbQueryOptions);

  // Identifies the result set. Both views use it to start over when the
  // filters change: the poster grid remounts, and the table clears its search
  // and scrolls back to the first row.
  const resultsKey = JSON.stringify(tmdbQueryOptions.queryKey);

  // Captured here and not inside `MediaGrid`, so that it stays the
  // server-rendered page count. When the user switches to the table, loads
  // more pages and switches back, the grid remounts, and a capture on each
  // mount would give the grid every accumulated card as its initial render.
  const [initialItemCount] = useState(() => queryResult.data.length);

  const notFoundLabel =
    deferredMediaType === "tv"
      ? t({
          en: "No TV shows found that match the criteria. Update the filters.",
          zh: "没有找到符合条件的电视剧，请更新筛选条件",
        })
      : t({
          en: "No movies found that match the criteria. Update the filters.",
          zh: "没有找到符合条件的电影，请更新筛选条件",
        });

  if (view === "table") {
    return (
      // A local boundary, because the lazy chunk suspends on the first switch
      // to this view. Without it the suspension would reach the page's boundary
      // around the list, so clicking "Table" would show the poster skeleton.
      <Suspense fallback={<div css={styles.tablePlaceholder} />}>
        <MediaTable
          queryResult={queryResult}
          mediaType={deferredMediaType}
          resultsKey={resultsKey}
          notFoundLabel={notFoundLabel}
        />
      </Suspense>
    );
  }

  return (
    <MediaGrid
      queryResult={queryResult}
      resultsKey={resultsKey}
      initialItemCount={initialItemCount}
      notFoundLabel={notFoundLabel}
    />
  );
}

const styles = stylex.create({
  // Reserves the space that the table is about to fill, so the page does not
  // jump while the grid chunk downloads. It has the same size as `MediaTable`'s
  // grid shell.
  tablePlaceholder: {
    blockSize: {
      default: "60dvh",
      [breakpoints.md]: "calc(100dvh - 18rem)",
    },
    minBlockSize: "24rem",
  },
});
