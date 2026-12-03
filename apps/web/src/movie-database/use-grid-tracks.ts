import { useLayoutEffect, useState } from "react";

export interface GridTracks {
  columnCount: number;
  columnWidth: number;
  gap: number;
}

function readTracks(grid: HTMLElement): GridTracks | null {
  const { gridTemplateColumns, columnGap } = getComputedStyle(grid);
  // Without a layout, such as under a hidden `Activity`, the style has no track
  // sizes in px.
  const columns = gridTemplateColumns
    .split(" ")
    .filter((track) => track.endsWith("px"));
  const columnWidth = columns.length > 0 ? parseFloat(columns[0]) : 0;
  return grid.clientWidth > 0 && columnWidth > 0
    ? { columnCount: columns.length, columnWidth, gap: parseFloat(columnGap) }
    : null;
}

/** The columns of a CSS grid of equal columns. `null` until it has a layout. */
export function useGridTracks(grid: HTMLElement | null) {
  const [tracks, setTracks] = useState<GridTracks | null>(null);

  useLayoutEffect(() => {
    if (grid === null) return;
    const measure = () => {
      const next = readTracks(grid);
      if (next === null) return;
      setTracks((current) =>
        current?.columnCount === next.columnCount &&
        current.columnWidth === next.columnWidth &&
        current.gap === next.gap
          ? current
          : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    return () => {
      observer.disconnect();
    };
  }, [grid]);

  return tracks;
}
