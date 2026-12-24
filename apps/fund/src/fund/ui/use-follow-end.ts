import { getScrollBehavior } from "@tuja/ui/utils/get-scroll-behavior";
import { useEffect, useRef, useState } from "react";
import type { ListImperativeAPI } from "react-window";

/** Where a list is scrolled to, as last seen. */
interface Place {
  top: number;
  height: number;
  room: number;
}

function placeOf(element: HTMLElement): Place {
  return {
    top: element.scrollTop,
    height: element.scrollHeight,
    room: element.clientHeight,
  };
}

/** Whether a list that followed its end, or not (`follows`), does so after it moved from `before` to `now`. Only a reader moves it up while its size stays: when a row turns out shorter than its estimate, the browser moves the list up by itself. */
function followsAt(follows: boolean, before: Place, now: Place): boolean {
  if (now.height - now.top - now.room <= 1) return true;
  const resized = now.height !== before.height || now.room !== before.room;
  return follows && (resized || now.top >= before.top);
}

function scrollToEnd(list: ListImperativeAPI | null, count: number) {
  if (!list?.element || count === 0) return;
  const { top, height, room } = placeOf(list.element);
  list.scrollToRow({
    align: "end",
    behavior: height - top - room < room ? getScrollBehavior() : "instant",
    index: count - 1,
  });
}

/**
 * Keeps a list at its end while rows come in and change height, until the
 * reader scrolls up. `ids` are the ids of its rows. `unseen` is how many rows
 * came after the last one that the reader saw at the end.
 */
export function useFollowEnd(
  list: ListImperativeAPI | null,
  ids: readonly string[],
) {
  const followsRef = useRef(true);
  const placeRef = useRef<Place>({ top: 0, height: 0, room: 0 });
  const count = ids.length;
  const last = ids.at(-1);
  const [seen, setSeen] = useState(last);
  const seenIndex = seen === undefined ? -1 : ids.lastIndexOf(seen);

  useEffect(() => {
    if (followsRef.current) scrollToEnd(list, count);
  }, [list, count]);
  useEffect(() => {
    if (followsRef.current || seenIndex === -1) setSeen(last);
  }, [last, seenIndex]);

  useEffect(() => {
    const element = list?.element;
    if (!element) return;
    const look = () => {
      const now = placeOf(element);
      followsRef.current = followsAt(followsRef.current, placeRef.current, now);
      placeRef.current = now;
      if (followsRef.current) setSeen(last);
    };
    const observer = new ResizeObserver(() => {
      look();
      if (followsRef.current) scrollToEnd(list, count);
    });
    observer.observe(element);
    const sizer = element.querySelector("[data-react-window-sizer]");
    if (sizer !== null) observer.observe(sizer);
    element.addEventListener("scroll", look, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", look);
    };
  }, [list, count, last]);

  return {
    /** Whether the list follows its end now. */
    followsRef,
    toEnd: () => {
      scrollToEnd(list, count);
    },
    /** Stops following, for example when the reader opens a row, so that its growth does not push it out of view. */
    stay: () => {
      followsRef.current = false;
    },
    unseen: seenIndex === -1 ? 0 : count - 1 - seenIndex,
  };
}
