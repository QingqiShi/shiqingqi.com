import { afterEach, describe, expect, it, vi } from "vitest";
import { clockAt } from "../test-support/clock-at.ts";
import { layOut } from "../test-support/lay-out.ts";
import { stubObservers } from "../test-support/stub-observers.ts";
import { createEffectRegistry } from "./create-effect-registry.ts";
import {
  createElementTracker,
  createMeasureContext,
} from "./create-element-tracker.ts";
import { NO_SETTINGS } from "./effect-setting-defaults.ts";
import { PAGE_SCOPE } from "./plan-scopes.ts";
import { VIEWPORT_ATTACHMENT } from "./resolve-attachment.ts";

const ON_PAGE = { scope: PAGE_SCOPE, holds: null };

function element(x: number, y: number, reads?: Element[]) {
  const div = document.createElement("div");
  document.body.append(div);
  layOut(div, { x, y, width: 100, height: 40 }, reads);
  return div;
}

/** A registry that tracks its elements, and a way to measure them all. */
function setUp() {
  const observers = stubObservers();
  const registry = createEffectRegistry();
  const untrack = registry.track((tracked) =>
    createElementTracker(tracked, () => {}),
  );
  const measureAll = (scrollX = 0, scrollY = 0) => {
    for (const tracker of registry.trackers()) {
      tracker.measure({
        ...createMeasureContext(() => 0, registry),
        scrollX,
        scrollY,
      });
    }
  };
  return { observers, registry, untrack, measureAll };
}

describe("createEffectRegistry tracking", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("shares one tracker between the registrations of an element, and destroys it with the last", () => {
    const { observers, registry } = setUp();
    const target = element(0, 0);
    const first = registry.register(target, 0b01, NO_SETTINGS, ON_PAGE);
    const second = registry.register(target, 0b10, NO_SETTINGS, ON_PAGE);
    expect([...registry.trackers()]).toHaveLength(1);
    first.remove();
    expect(observers.resizeObserversOf(target)).toBe(1);
    second.remove();
    expect([...registry.trackers()]).toHaveLength(0);
    expect(observers.resizeObserversOf(target)).toBe(0);
  });

  it("gives an element that registers again a new tracker, and leaks nothing", () => {
    const { observers, registry, measureAll } = setUp();
    const target = element(0, 0);
    registry.register(target, 0, NO_SETTINGS, ON_PAGE).remove();
    registry.register(target, 0, NO_SETTINGS, ON_PAGE);
    measureAll();
    expect(observers.resizeObserversOf(target)).toBe(1);
    expect(observers.intersectionObservers()).toBe(1);
  });

  it("destroys every tracker when tracking stops", () => {
    const { observers, registry, untrack, measureAll } = setUp();
    const target = element(0, 0);
    registry.register(target, 0, NO_SETTINGS, ON_PAGE);
    measureAll();
    untrack();
    expect([...registry.trackers()]).toHaveLength(0);
    expect(observers.resizeObserversOf(target)).toBe(0);
    expect(observers.intersectionObservers()).toBe(0);
    expect(registry.records(clockAt())).toEqual([]);
  });
});

describe("an occluder", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  const ON_VIEWPORT = { ...ON_PAGE, attachment: VIEWPORT_ATTACHMENT };

  function shownUnder(occluder: typeof ON_PAGE) {
    const { registry, measureAll } = setUp();
    const onPage = element(0, 0);
    const onViewport = element(0, 0);
    const withDust = element(0, 0);
    registry.register(onPage, 1, NO_SETTINGS, ON_PAGE);
    registry.register(onViewport, 1, NO_SETTINGS, ON_VIEWPORT);
    registry.register(
      withDust,
      1,
      {
        ...NO_SETTINGS,
        dust: { density: 0, burst: 1, shakes: 0 },
      },
      ON_PAGE,
    );
    registry.register(element(50, 0), 0, NO_SETTINGS, {
      ...occluder,
      occludes: true,
    });
    measureAll();
    const shown = registry.records(clockAt()).map((record) => record.element);
    return {
      onPage: shown.includes(onPage),
      onViewport: shown.includes(onViewport),
      withDust: shown.includes(withDust),
    };
  }

  it("on the viewport, such as a toast, leaves the effects that scroll with the page, except dust", () => {
    expect(shownUnder(ON_VIEWPORT)).toEqual({
      onPage: true,
      onViewport: false,
      withDust: false,
    });
  });

  it("on the page takes away every effect that it overlaps", () => {
    expect(shownUnder(ON_PAGE)).toEqual({
      onPage: false,
      onViewport: false,
      withDust: false,
    });
  });
});
