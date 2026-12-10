"use client";

import { Callout } from "@tuja/ui/components/callout";
import { useEffect, useRef } from "react";
import { scrollerOf } from "./scroller-of.ts";

/** The space to keep clear at the top of the sheet for its title row, and at the bottom for its buttons. */
const ROOM_PX = 104;

/** Shows why the server denied what the user sent. The sheet scrolls to it, because the user is looking at the button that was pressed. */
export function Denied({ error }: { error: string | null }) {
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
