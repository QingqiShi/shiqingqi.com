import { useRef, useState, type MouseEvent } from "react";
import {
  useSegmentTrack,
  type SegmentTrackOptions,
} from "../forms/use-segment-track.ts";
import { isPlainClick } from "./is-plain-click.ts";

interface TabPressOptions extends Pick<
  SegmentTrackOptions<HTMLDivElement>,
  "effect" | "surface" | "orientation" | "scrolls" | "hoverSurface"
> {
  /** The tab of the page the user is on, or -1 for none. */
  current: number;
}

/**
 * The press, the drag and the indicator of a track of links to the top-level
 * destinations. `TabBar` and the rail of `TabView` share it. A press on a tab
 * moves the indicator there at once, and a drag from it moves the indicator
 * across the tabs. When a drag ends, the release follows the link under the
 * indicator. A tap follows the tab's own link, as a click does. The indicator
 * stays on the tab that a click went to until that tab's page is the current
 * one. It returns what `useSegmentTrack` returns, with a `<div>` as the track
 * and a link as each segment.
 *
 * @internal
 */
export function useTabPress({ current, ...options }: TabPressOptions) {
  // The tab a click went to, held under the indicator until the page it
  // opens is the current one.
  const [followed, setFollowed] = useState<{
    index: number;
    from: number;
  } | null>(null);
  if (followed !== null && followed.from !== current) {
    setFollowed(null);
  }
  // The tab that a tap released on. The indicator stays on it until the
  // click that the release causes. In iOS Safari, this click can come many
  // frames after the release.
  const [tapped, setTapped] = useState<number | null>(null);
  const resting = tapped ?? followed?.index ?? current;
  const droppedRef = useRef(false);
  const track = useSegmentTrack<HTMLDivElement>({
    ...options,
    selected: resting,
    handlers: {
      onPointerDown() {
        droppedRef.current = false;
        setTapped(null);
      },
    },
    onDrop(drop) {
      if (drop.dragged) {
        droppedRef.current = true;
        drop.element.click();
      } else {
        setTapped(drop.index);
      }
    },
  });

  return {
    ...track,
    props: {
      ...track.props,
      onClickCapture: (event: MouseEvent<HTMLElement>) => {
        setTapped(null);
        // After a drag, the release already follows the link under the
        // indicator, so the click that the pointer then makes is stopped. A
        // click without a pointer has a detail of 0 and goes on to the link.
        if (droppedRef.current && event.detail > 0) {
          droppedRef.current = false;
          event.preventDefault();
          event.stopPropagation();
        }
      },
    },
    segment: (index: number) => ({
      ...track.segment(index),
      draggable: false,
      onClick: (event: MouseEvent<HTMLAnchorElement>) => {
        if (isPlainClick(event)) {
          setFollowed({ index, from: current });
        }
      },
    }),
  };
}
