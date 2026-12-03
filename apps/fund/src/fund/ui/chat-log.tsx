"use client";

import { ArrowDownIcon } from "@phosphor-icons/react/dist/ssr/ArrowDown";
import * as stylex from "@stylexjs/stylex";
import {
  defaultRangeExtractor,
  observeElementOffset,
  useVirtualizer,
} from "@tanstack/react-virtual";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { rhythm, space } from "@tuja/ui/tokens.stylex";
import {
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

const NEAR_END = 48;
const OVERSCAN = 8;

const styles = stylex.create({
  scroller: {
    position: "absolute",
    inset: 0,
    overflowY: "auto",
    overflowAnchor: "none",
    paddingInline: space._3,
    paddingBlockEnd: space._3,
  },
  content: { position: "relative" },
  row: { position: "absolute", insetInline: 0, paddingBlockStart: rhythm.item },
  newer: {
    position: "absolute",
    insetBlockEnd: space._3,
    insetInline: 0,
    display: "flex",
    justifyContent: "center",
    pointerEvents: "none",
  },
  newerButton: { pointerEvents: "auto" },
});

/**
 * A chat of any length in the box that holds it, oldest first, with only the
 * rows near the view in the page. It opens at its end and stays there while
 * rows come, unless the reader has scrolled up, when a button counts what
 * came since.
 */
export function ChatLog({
  label,
  count,
  rowKey,
  rowHeight,
  children,
}: {
  label: string;
  count: number;
  rowKey: (index: number) => string;
  /** About how high a row is, until it has been drawn. */
  rowHeight: (index: number) => number;
  /** Draws a row. */
  children: (index: number) => ReactNode;
}) {
  "use no memo";

  const scrollerRef = useRef<HTMLDivElement>(null);
  const heightRef = useRef(0);
  const countRef = useRef(count);
  const reportRef = useRef<(top: number, isScrolling: boolean) => void>(null);
  const [atEnd, setAtEnd] = useState(true);
  const [seen, setSeen] = useState(count);
  if (seen !== count && (atEnd || count < seen)) setSeen(count);
  // The row with the focus stays in the page wherever the reader scrolls: a
  // sheet that opened from it gives the focus back to it.
  const [focused, setFocused] = useState<number | null>(null);
  const newest = t({ en: "{n} new", zh: "{n} 条新消息" });
  const virtualizer = useVirtualizer({
    count,
    getScrollElement: () => scrollerRef.current,
    getItemKey: rowKey,
    estimateSize: rowHeight,
    overscan: OVERSCAN,
    rangeExtractor: (range) => {
      const shown = defaultRangeExtractor(range);
      if (focused === null || focused >= count || shown.includes(focused)) {
        return shown;
      }
      return [...shown, focused].sort((a, b) => a - b);
    },
    anchorTo: "end",
    followOnAppend: true,
    scrollEndThreshold: NEAR_END,
    observeElementOffset: (instance, report) => {
      reportRef.current = report;
      return observeElementOffset(instance, report);
    },
    directDomUpdates: true,
    directDomUpdatesMode: "position",
    onChange: (instance) => {
      if (scrollerRef.current?.clientHeight !== heightRef.current) return;
      setAtEnd(instance.isAtEnd());
    },
  });
  // A box that gets lower leaves the reader short of the end, where the list
  // would no longer follow it.
  const onResize = useEffectEvent((height: number) => {
    heightRef.current = height;
    if (atEnd) virtualizer.scrollToEnd();
    else setAtEnd(virtualizer.isAtEnd());
  });
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (scroller === null) return;
    onResize(scroller.clientHeight);
    const observer = new ResizeObserver(() => {
      onResize(scroller.clientHeight);
    });
    observer.observe(scroller);
    return () => {
      observer.disconnect();
    };
  }, []);
  // The list hears of a scroll with the next frame, so a jump to other rows
  // would be painted once with none of them. A reader who is on the way
  // through the chat is left alone: this says that the scroll is at rest.
  const onCount = useEffectEvent(() => {
    const scroller = scrollerRef.current;
    if (scroller !== null && (atEnd || count < countRef.current)) {
      reportRef.current?.(scroller.scrollTop, false);
    }
    countRef.current = count;
  });
  useLayoutEffect(() => {
    onCount();
  }, [count]);

  return (
    <>
      <div
        ref={scrollerRef}
        css={styles.scroller}
        tabIndex={0}
        role="log"
        aria-label={label}
        // A log reads out what is added to it, and the rows come and go as
        // the reader scrolls.
        aria-live={atEnd ? "polite" : "off"}
      >
        <div ref={virtualizer.containerRef} css={styles.content}>
          {virtualizer.getVirtualItems().map(({ key, index }) => (
            <div
              key={key}
              ref={virtualizer.measureElement}
              data-index={index}
              css={styles.row}
              onFocus={() => {
                setFocused(index);
              }}
            >
              {children(index)}
            </div>
          ))}
        </div>
      </div>
      {seen < count ? (
        <div css={styles.newer}>
          <Button
            size="sm"
            look="primary"
            icon={<ArrowDownIcon weight="bold" />}
            css={styles.newerButton}
            onClick={() => {
              virtualizer.scrollToEnd();
            }}
          >
            {newest.replace("{n}", String(count - seen))}
          </Button>
        </div>
      ) : null}
    </>
  );
}
