"use client";

import * as stylex from "@stylexjs/stylex";
import { headerControlsTokens } from "@tuja/ui/components/header-controls.stylex";
import { getScrollBehavior } from "@tuja/ui/utils/get-scroll-behavior";
import { usePathname } from "next/navigation";
import { useRef, useState, type PropsWithChildren } from "react";
import type {
  MatchMode,
  MediaFilters,
  MediaType,
  MediaView,
  Sort,
} from "#src/movie-database/types.ts";
import { MediaFiltersContext } from "./media-filters-context";
import { readMediaFiltersSearchParams } from "./read-media-filters-search-params";

const emptyFilters = {
  matchMode: "all",
  sort: "popularity.desc",
  mediaType: "movie",
  view: "grid",
} satisfies {
  matchMode: MatchMode;
  sort: Sort;
  mediaType: MediaType;
  view: MediaView;
};

function buildFiltersSearchParams(filters: MediaFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.mediaType === "tv") {
    params.append("type", "tv");
  }
  filters.genres.forEach((genre) => {
    params.append("genre", genre);
  });
  if (filters.matchMode !== emptyFilters.matchMode) {
    params.append("genreFilterType", filters.matchMode);
  }
  if (filters.sort !== emptyFilters.sort) {
    params.append("sort", filters.sort);
  }
  if (filters.view !== emptyFilters.view) {
    params.append("view", filters.view);
  }
  return params;
}

interface MediaFiltersProviderProps {
  defaultFilters?: {
    genres?: string[];
    matchMode?: MatchMode;
    sort?: Sort;
    mediaType?: MediaType;
    view?: MediaView;
  };
}

export function MediaFiltersProvider({
  children,
  defaultFilters,
}: PropsWithChildren<MediaFiltersProviderProps>) {
  const pathname = usePathname();

  const [mediaFilters, setMediaFilters] = useState<MediaFilters>(() => {
    // The client reads the live URL, not `defaultFilters`. `commit()` changes
    // the URL without going through the server, so a remount (for example
    // after an error boundary reset) must not replay the stale server
    // snapshot. `defaultFilters` is the server's parse of the request URL and
    // is used only for the server render.
    const seed =
      typeof window === "undefined"
        ? defaultFilters
        : readMediaFiltersSearchParams(
            new URLSearchParams(window.location.search),
          );

    return {
      genres: new Set<string>(seed?.genres),
      matchMode: seed?.matchMode ?? emptyFilters.matchMode,
      sort: seed?.sort ?? emptyFilters.sort,
      mediaType: seed?.mediaType ?? emptyFilters.mediaType,
      view: seed?.view ?? emptyFilters.view,
    };
  });

  const buildUrl = (nextFilters: MediaFilters) => {
    const params = buildFiltersSearchParams(nextFilters);
    const searchString = params.toString();
    return `${pathname}${searchString ? `?${searchString}` : ""}`;
  };

  const resultsRef = useRef<HTMLDivElement>(null);

  // The list starts over, so a user who has scrolled into it goes back to the
  // top of the list, where the filter bar sticks under the header. Scrolling
  // to the top of the page would move the bar they just used out of view. A
  // user who is still above the results stays where they are.
  const scrollToResults = () => {
    const results = resultsRef.current;
    if (!results) return;
    const clearance =
      Number.parseFloat(getComputedStyle(results).scrollMarginBlockStart) || 0;
    if (results.getBoundingClientRect().top >= clearance) return;
    results.scrollIntoView({ behavior: getScrollBehavior(), block: "start" });
  };

  const commit = (next: MediaFilters) => {
    setMediaFilters(next);
    window.history.replaceState({}, "", buildUrl(next));
    scrollToResults();
  };

  const toggleGenre = (genreId: string) => {
    const newGenres = new Set(mediaFilters.genres);
    if (newGenres.has(genreId)) {
      newGenres.delete(genreId);
    } else {
      newGenres.add(genreId);
    }
    commit({ ...mediaFilters, genres: newGenres });
  };

  const toggleGenreUrl = (genreId: string) => {
    const newGenres = new Set(mediaFilters.genres);
    if (newGenres.has(genreId)) {
      newGenres.delete(genreId);
    } else {
      newGenres.add(genreId);
    }
    return buildUrl({ ...mediaFilters, genres: newGenres });
  };

  const setMatchMode = (mode: MatchMode) => {
    commit({ ...mediaFilters, matchMode: mode });
  };

  const setSort = (sort: Sort) => {
    commit({ ...mediaFilters, sort });
  };

  const canReset =
    mediaFilters.genres.size > 0 ||
    mediaFilters.matchMode !== emptyFilters.matchMode ||
    mediaFilters.sort !== emptyFilters.sort;

  // Switching media type clears every filter, but keeps the chosen layout —
  // the user asked to see TV shows, not to go back to posters.
  const clearedFilters = (mediaType: MediaType): MediaFilters => ({
    genres: new Set<string>(),
    matchMode: emptyFilters.matchMode,
    sort: emptyFilters.sort,
    mediaType,
    view: mediaFilters.view,
  });

  const setMediaType = (type: MediaType) => {
    commit(clearedFilters(type));
  };

  const reset = () => {
    commit(clearedFilters(mediaFilters.mediaType));
  };

  const resetUrl = () => buildUrl(clearedFilters(mediaFilters.mediaType));

  const setView = (view: MediaView) => {
    commit({ ...mediaFilters, view });
  };

  return (
    <MediaFiltersContext
      value={{
        ...mediaFilters,
        canReset,
        toggleGenre,
        toggleGenreUrl,
        setMatchMode,
        setSort,
        setMediaType,
        setView,
        reset,
        resetUrl,
      }}
    >
      <div ref={resultsRef} css={styles.results}>
        {children}
      </div>
    </MediaFiltersContext>
  );
}

const styles = stylex.create({
  // Scrolls to the position where the filter bar sticks, so the bar ends up
  // under the header and not behind it.
  results: {
    scrollMarginBlockStart: headerControlsTokens.clearance,
  },
});
