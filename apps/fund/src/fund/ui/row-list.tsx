"use client";

import * as stylex from "@stylexjs/stylex";
import { EffectAttachment } from "@tuja/ui/components/effect-attachment";
import { useFlowBlock } from "@tuja/ui/hooks/use-flow-block";
import { useScrollRegion } from "@tuja/ui/hooks/use-scroll-region";
import { mergeRefs } from "@tuja/ui/utils/merge-refs";
import {
  useLayoutEffect,
  useRef,
  useState,
  type AriaAttributes,
  type CSSProperties,
  type ReactNode,
  type UIEvent,
} from "react";
import {
  List,
  useDynamicRowHeight,
  type DynamicRowHeight,
  type ListImperativeAPI,
  type ListProps,
} from "react-window";

const styles = stylex.create({
  scroller: {
    blockSize: "100%",
    overflowY: "auto",
    overflowAnchor: "none",
  },
  content: { position: "relative" },
});

const placeOf = (row: HTMLElement) => {
  const y = /translateY\((-?[\d.]+)px\)/.exec(row.style.transform)?.[1];
  return y === undefined ? null : Number(y);
};

const heightOf = (element: HTMLElement) =>
  Number.parseFloat(getComputedStyle(element).height);

/**
 * Puts the rows where the list will put them once it has measured them again,
 * which takes it until the next frame. Without this, a motion that starts in
 * the commit of a change of height finds the rows at their old places.
 */
function createRowPlacer() {
  let heights: DynamicRowHeight | null = null;
  let length: number | null = null;
  return {
    /** Call it in each commit that gives the list new heights. */
    update(next: DynamicRowHeight) {
      heights = next;
      length = null;
    },
    place(content: HTMLElement) {
      const sizer = content.querySelector<HTMLElement>(
        "[data-react-window-sizer]",
      );
      const rows = [
        ...content.querySelectorAll<HTMLElement>("[aria-posinset]"),
      ].map((element) => ({
        element,
        index: Number(element.getAttribute("aria-posinset")) - 1,
        height: heightOf(element),
      }));
      let at = rows.length === 0 ? null : placeOf(rows[0].element);
      // Until the list has hydrated, its rows stand in the flow of the page.
      if (heights === null || sizer === null || at === null) return;
      let grown = 0;
      for (const { element, index, height } of rows) {
        element.style.transform = `translateY(${String(at)}px)`;
        at += height;
        grown += height - (heights.getRowHeight(index) ?? height);
      }
      length ??= Number.parseFloat(sizer.style.height);
      sizer.style.height = `${String(length + grown)}px`;
    },
  };
}

/**
 * A long list that scrolls in its own box and renders only the rows in view.
 * A row whose text turns into its translation moves the rows around it to
 * their new places, and the effects in the rows scroll with them. Each row is
 * a `RowBox`.
 */
export function RowList<RowProps extends object>({
  defaultRowHeight,
  scroller,
  scrollerRef,
  onScroll,
  ...list
}: Pick<
  ListProps<RowProps>,
  | "rowComponent"
  | "rowCount"
  | "rowKey"
  | "rowProps"
  | "onRowsRendered"
  | "aria-label"
> & {
  /** The estimated height of a row that is not rendered yet. */
  defaultRowHeight: number;
  listRef: (list: ListImperativeAPI | null) => void;
  /** The box that scrolls, as `scrollerRef` gave it. */
  scroller: HTMLElement | null;
  scrollerRef: (scroller: HTMLElement | null) => void;
  onScroll?: (event: UIEvent<HTMLElement>) => void;
}) {
  const rowHeight = useDynamicRowHeight({ defaultRowHeight });
  const contentRef = useRef<HTMLDivElement>(null);
  const [placer] = useState(createRowPlacer);
  useLayoutEffect(() => {
    placer.update(rowHeight);
  }, [placer, rowHeight]);
  const region = useScrollRegion();
  // A block with no box, before the rows, so that a motion places them all before it measures the first.
  const { ref: placerRef } = useFlowBlock({
    place: () => {
      if (contentRef.current !== null) placer.place(contentRef.current);
    },
  });
  return (
    <div
      ref={mergeRefs<HTMLElement>(region.scroller, scrollerRef)}
      css={styles.scroller}
      onScroll={onScroll}
      tabIndex={0}
    >
      <div ref={mergeRefs(contentRef, region.content)} css={styles.content}>
        <span ref={placerRef} hidden />
        <EffectAttachment value={region}>
          <List {...list} rowHeight={rowHeight} scrollElement={scroller} />
        </EffectAttachment>
      </div>
    </div>
  );
}

/** The box of one row in a `RowList`. */
export function RowBox({
  ariaAttributes,
  style,
  children,
}: {
  ariaAttributes: AriaAttributes;
  style: CSSProperties;
  children: ReactNode;
}) {
  const { ref } = useFlowBlock();
  return (
    <div ref={ref} {...ariaAttributes} style={style}>
      {children}
    </div>
  );
}
