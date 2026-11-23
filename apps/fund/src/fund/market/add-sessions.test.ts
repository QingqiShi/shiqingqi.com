import { describe, expect, it } from "vitest";
import { addSessions } from "./add-sessions.ts";

describe("addSessions", () => {
  it("skips weekends and holidays in both directions", () => {
    // 2026-11-20 is a Friday; 2026-11-26 is Thanksgiving.
    expect(addSessions("2026-11-20", 1)).toBe("2026-11-23");
    expect(addSessions("2026-11-23", -1)).toBe("2026-11-20");
    expect(addSessions("2026-11-25", 1)).toBe("2026-11-27");
    expect(addSessions("2026-11-30", -3)).toBe("2026-11-24");
  });
});
