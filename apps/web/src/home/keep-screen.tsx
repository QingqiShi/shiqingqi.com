"use client";

import { getScrollBehavior } from "@tuja/ui/utils/get-scroll-behavior";
import { useEffect } from "react";
import { homeTokens } from "./home-layout.stylex.ts";

const SCREEN = homeTokens.screen.slice("var(".length, -1);

/** Safari on iOS can count its toolbar as part of `svh`. */
const holdScreen = () => {
  const root = document.documentElement;
  root.style.removeProperty(SCREEN);
  const probe = document.createElement("div");
  probe.style.cssText =
    "position: absolute; visibility: hidden; height: 100svh";
  document.body.append(probe);
  const isWrong = probe.offsetHeight > innerHeight + 1;
  probe.remove();
  if (isWrong) root.style.setProperty(SCREEN, `${String(innerHeight)}px`);
};

/**
 * Keeps the visitor on a screen where the browser does not. When they turn their
 * device, every screen gets a new height, and the browser may snap to another
 * one.
 */
export function KeepScreen() {
  useEffect(() => {
    const abort = new AbortController();
    const screens = [...document.querySelectorAll("[data-snap]")];
    let width = innerWidth;
    let current: Element | undefined;
    let frame = 0;
    const find = () => {
      if (innerWidth !== width) return;
      const middle = innerHeight / 2;
      current = screens.find(
        (screen) => screen.getBoundingClientRect().bottom > middle,
      );
    };
    holdScreen();
    find();
    addEventListener("scroll", find, { signal: abort.signal, passive: true });
    // A tap on the status bar of iOS scrolls to the space above the first
    // screen, and the browser does not snap after it.
    addEventListener(
      "scrollend",
      () => {
        const first = screens.at(0);
        if (first && first.getBoundingClientRect().top > 1) {
          first.scrollIntoView({ behavior: getScrollBehavior() });
        }
      },
      { signal: abort.signal },
    );
    addEventListener(
      "resize",
      () => {
        if (innerWidth === width || frame) return;
        // The browser lays out and snaps first.
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => {
            frame = 0;
            width = innerWidth;
            holdScreen();
            const box = current?.getBoundingClientRect();
            const middle = innerHeight / 2;
            if (box && (box.top > middle || box.bottom < middle)) {
              current?.scrollIntoView({ behavior: "instant" });
            }
          });
        });
      },
      { signal: abort.signal },
    );
    return () => {
      abort.abort();
      cancelAnimationFrame(frame);
      document.documentElement.style.removeProperty(SCREEN);
    };
  }, []);
  return null;
}
