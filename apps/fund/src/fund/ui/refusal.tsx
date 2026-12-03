"use client";

import { Callout } from "@tuja/ui/components/callout";
import { useEffect, useRef } from "react";
import { scrollerOf } from "./scroller-of.ts";

/** Room for the title row of the sheet above it, and for the buttons below it. */
const ROOM_PX = 104;

/** Why what the owner sent was refused. The sheet scrolls to it, because the owner looks at the button that was pressed. */
export function Refusal({ error }: { error: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const scroller = scrollerOf(ref.current);
    if (ref.current === null || scroller === null) return;
    const callout = ref.current.getBoundingClientRect();
    const view = scroller.getBoundingClientRect();
    const below = callout.bottom + ROOM_PX - view.bottom;
    const above = view.top + ROOM_PX - callout.top;
    scroller.scrollBy({
      top: below > 0 ? below : above > 0 ? -above : 0,
      behavior: "instant",
    });
  }, [error]);
  return error === null ? null : (
    <Callout ref={ref} intent="destructive">
      {error}
    </Callout>
  );
}
