import { useLayoutEffect, useState } from "react";

/**
 * The width of the empty room that the column keeps in the flow. The fixed
 * column takes that width. It keeps the last width after the room is gone,
 * while the column leaves.
 *
 * @internal
 */
export function useSideColumnRoomWidth(room: HTMLElement | null) {
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (room === null) return;
    const measure = () => {
      setWidth(room.getBoundingClientRect().width);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(room);
    return () => {
      observer.disconnect();
    };
  }, [room]);
  return width;
}
