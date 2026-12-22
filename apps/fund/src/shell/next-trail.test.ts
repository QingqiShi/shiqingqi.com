import { expect, it } from "vitest";
import { currentDestination, nextTrail, type Trail } from "./next-trail.ts";

/** Opens each path in turn, the first one directly. */
function walk(...paths: string[]) {
  let trail: Trail | null = null;
  for (const path of paths) trail = nextTrail(trail, { path, search: "" });
  if (trail === null) throw new Error("No path");
  return {
    back: trail.at(-2)?.path,
    tab: currentDestination(trail),
  };
}

const STOCK = "/stocks/AAPL";
const VIEW = "/research/views/rates";
const SESSION = "/manager/sessions/1";

it("leads back to the page that opened this one, under the tab where the visitor started", () => {
  expect(walk("/", STOCK, VIEW)).toEqual({ back: STOCK, tab: "/" });
  expect(walk("/", STOCK, VIEW, STOCK)).toEqual({ back: "/", tab: "/" });
  expect(walk("/", SESSION)).toEqual({ back: "/", tab: "/" });
  expect(walk("/", "/research", VIEW, STOCK)).toEqual({
    back: VIEW,
    tab: "/research",
  });
});

it("leads back to a page's place in the app when the visitor opened it directly", () => {
  expect(walk(STOCK)).toEqual({ back: "/", tab: "/" });
  expect(walk(`${STOCK}/reason`)).toEqual({ back: STOCK, tab: "/" });
  expect(walk(`${STOCK}/reason`, STOCK)).toEqual({ back: "/", tab: "/" });
  expect(walk(`${VIEW}/chain`)).toEqual({ back: VIEW, tab: "/research" });
  expect(walk(`${SESSION}/room`)).toEqual({ back: SESSION, tab: "/manager" });
  expect(walk("/files/notes/a.md")).toEqual({
    back: "/files",
    tab: "/manager",
  });
  expect(walk("/account/limits/policy")).toEqual({
    back: "/account/limits",
    tab: "/",
  });
});
