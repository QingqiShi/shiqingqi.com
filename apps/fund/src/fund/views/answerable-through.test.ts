import { describe, expect, it } from "vitest";
import { answerableThrough } from "./answerable-through.ts";

describe("answerableThrough", () => {
  const order = {
    placedFor: "2026-11-24",
    validUntil: "2026-11-27",
    checkedThrough: null,
  };

  it("waits for the order's first session", () => {
    expect(answerableThrough(order, "2026-11-23")).toBeNull();
  });

  it("runs to today while the order is live", () => {
    expect(answerableThrough(order, "2026-11-25")).toBe("2026-11-25");
  });

  it("stops at the order's last session", () => {
    expect(answerableThrough(order, "2026-11-30")).toBe("2026-11-27");
  });

  it("has nothing to ask once the owner answered through that date", () => {
    expect(
      answerableThrough(
        { ...order, checkedThrough: "2026-11-25" },
        "2026-11-25",
      ),
    ).toBeNull();
  });
});
