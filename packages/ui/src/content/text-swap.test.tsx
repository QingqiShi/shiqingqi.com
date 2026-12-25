import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { spectrumRuns } from "../effect-layer/spectrum-runs.ts";
import { TextSwap } from "./text-swap.tsx";

/** Longer than any change takes, in steps, because each stage starts its own timer. */
function comeToRest() {
  for (let step = 0; step < 50; step++) {
    act(() => {
      vi.advanceTimersByTime(100);
    });
  }
}

function showOnScreen() {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 300, 60),
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      readonly report: (entries: { isIntersecting: boolean }[]) => void;
      constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
        this.report = report;
      }
      observe() {
        this.report([{ isIntersecting: true }]);
      }
      disconnect() {}
    },
  );
}

describe("TextSwap", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    showOnScreen();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function showBoth() {
    const { container, rerender } = render(<TextSwap text="Hello" pending />);
    comeToRest();
    rerender(<TextSwap text="你好" pending={false} />);
    return container;
  }

  it("leaves only the next text, when nothing draws the change", () => {
    const container = showBoth();
    expect(container.textContent).toContain("你好");
    comeToRest();
    expect(container.textContent).toBe("你好");
  });

  it("leaves only the next text, shown, when the effect layer never gets ready", () => {
    const stop = spectrumRuns.onChange(() => {});
    const container = showBoth();
    expect(container.textContent).toBe("Hello你好");
    comeToRest();
    stop();
    expect(container.textContent).toBe("你好");
    expect(container.querySelector("[inert]")).toBeNull();
  });

  it("keeps the text when no next one came", () => {
    const { container, rerender } = render(<TextSwap text="Hello" pending />);
    comeToRest();
    rerender(<TextSwap text="Hello" pending={false} />);
    comeToRest();
    expect(container.textContent).toBe("Hello");
    expect(screen.getByText("Hello").closest("[aria-busy]")).toBeNull();
  });

  it("shows another text at once when none was on its way", () => {
    const { container, rerender } = render(
      <TextSwap text="Hello" pending={false} />,
    );
    rerender(<TextSwap text="Goodbye" pending={false} />);
    expect(container.textContent).toBe("Goodbye");
  });
});
