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

/** How long after the reader's last wheel, touch or key a scroll still counts as theirs, in milliseconds. */
const READER_MS = 500;
const READER_EVENTS = ["wheel", "touchmove", "keydown"] as const;

/**
 * Whether a list that followed its end, or not (`follows`), does so after it
 * moved from `before` to `now`. Only a reader moves it up while its size stays:
 * when a row turns out shorter than its estimate, the browser moves the list
 * up by itself. When both happen at once, `isReader` tells that the reader
 * scrolls now.
 */
function followsAt(
  follows: boolean,
  before: Place,
  now: Place,
  isReader: boolean,
): boolean {
  if (now.height - now.top - now.room <= 1) return true;
  const resized = now.height !== before.height || now.room !== before.room;
  return follows && ((resized && !isReader) || now.top >= before.top);
}

function scrollToEnd(
  list: ListImperativeAPI | null,
  scroller: HTMLElement | null,
  count: number,
) {
  if (list === null || scroller === null || count === 0) return;
  const { top, height, room } = placeOf(scroller);
  list.scrollToRow({
    align: "end",
    behavior: height - top - room < room ? getScrollBehavior() : "instant",
    index: count - 1,
  });
}

/**
 * Keeps a list at its end while rows come in and change height, until the
 * reader scrolls up. `scroller` is the box that scrolls it. `ids` are the ids
 * of its rows. `unseen` is how many rows
 * came after the last one that the reader saw at the end.
 */
export function useFollowEnd(
  list: ListImperativeAPI | null,
  scroller: HTMLElement | null,
  ids: readonly string[],
) {
  const followsRef = useRef(true);
  const placeRef = useRef<Place>({ top: 0, height: 0, room: 0 });
  const count = ids.length;
  const last = ids.at(-1);
  const [seen, setSeen] = useState(last);
  const seenIndex = seen === undefined ? -1 : ids.lastIndexOf(seen);

  useEffect(() => {
    if (followsRef.current) scrollToEnd(list, scroller, count);
  }, [list, scroller, count]);
  useEffect(() => {
    if (followsRef.current || seenIndex === -1) setSeen(last);
  }, [last, seenIndex]);

  useEffect(() => {
    if (scroller === null) return;
    let readerAt = Number.NEGATIVE_INFINITY;
    const onReader = () => {
      readerAt = performance.now();
    };
    const look = () => {
      const now = placeOf(scroller);
      followsRef.current = followsAt(
        followsRef.current,
        placeRef.current,
        now,
        performance.now() - readerAt < READER_MS,
      );
      placeRef.current = now;
      if (followsRef.current) setSeen(last);
    };
    const observer = new ResizeObserver(() => {
      look();
      if (followsRef.current) scrollToEnd(list, scroller, count);
    });
    observer.observe(scroller);
    const sizer = scroller.querySelector("[data-react-window-sizer]");
    if (sizer !== null) observer.observe(sizer);
    scroller.addEventListener("scroll", look, { passive: true });
    for (const type of READER_EVENTS) {
      scroller.addEventListener(type, onReader, { passive: true });
    }
    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", look);
      for (const type of READER_EVENTS) {
        scroller.removeEventListener(type, onReader);
      }
    };
  }, [list, scroller, count, last]);

  return {
    /** Whether the list follows its end now. */
    followsRef,
    toEnd: () => {
      scrollToEnd(list, scroller, count);
    },
    /** Stops following, for example when the reader opens a row, so that its growth does not push it out of view. */
    stay: () => {
      followsRef.current = false;
    },
    unseen: seenIndex === -1 ? 0 : count - 1 - seenIndex,
  };
}
