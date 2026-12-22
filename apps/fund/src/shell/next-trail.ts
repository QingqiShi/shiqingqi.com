/** The pages in the tab bar, each the root of the pages that open from it. */
export const DESTINATIONS = ["/", "/research", "/manager"] as const;
export type Destination = (typeof DESTINATIONS)[number];

export const SETTINGS = "/settings";

function isUnder(root: string, path: string): boolean {
  return path === root || path.startsWith(`${root}/`);
}

function isDestination(path: string): path is Destination {
  return DESTINATIONS.some((destination) => destination === path);
}

/** The path without its last part. */
function above(path: string): string {
  return path.slice(0, path.lastIndexOf("/")) || "/";
}

/** How many parts a path has: 2 for `/stocks/AAPL`. */
function depthOf(path: string): number {
  return path.split("/").length - 1;
}

/** The page that the way back of `path` leads to when the visitor opened `path` directly. The pages of the team's files sit beside `/manager` and those of the stocks beside `/`; every other page sits under its parent. */
function parentOf(path: string): string {
  if (isUnder("/research/views", path)) {
    return depthOf(path) > 3 ? above(path) : "/research";
  }
  if (isUnder("/manager/sessions", path)) {
    return depthOf(path) > 3 ? above(path) : "/manager";
  }
  if (path === "/files") return "/manager";
  if (isUnder("/files", path)) return "/files";
  if (isUnder("/stocks", path)) return depthOf(path) > 2 ? above(path) : "/";
  return above(path);
}

/** A page that the visitor passed: its path without the locale, and its query with the question mark. */
export interface TrailPage {
  path: string;
  search: string;
}

/** The pages from a destination down to the page that shows, each opened from the one before it. */
export type Trail = readonly [TrailPage, ...TrailPage[]];

function trailTo(page: TrailPage): Trail {
  if (isDestination(page.path)) return [page];
  return [...trailTo({ path: parentOf(page.path), search: "" }), page];
}

/**
 * The trail once `page` shows. A page that is on the trail already is one
 * that the visitor went back to, so the trail ends there, and a destination
 * starts a new one. Without a trail, `page` was opened directly, and the
 * trail is the one that its place in the app gives it.
 */
export function nextTrail(trail: Trail | null, page: TrailPage): Trail {
  if (trail === null || isDestination(page.path)) return trailTo(page);
  const [root, ...rest] = trail;
  const place = rest.findIndex(({ path }) => path === page.path);
  return [root, ...(place < 0 ? rest : rest.slice(0, place)), page];
}

/** The destination whose tab is current on the page at the end of `trail`; null on Settings, which has a link of its own. A page keeps the destination that it was opened from. */
export function currentDestination(trail: Trail): Destination | null {
  if (trail.at(-1)?.path === SETTINGS) return null;
  const [{ path }] = trail;
  return isDestination(path) ? path : null;
}
