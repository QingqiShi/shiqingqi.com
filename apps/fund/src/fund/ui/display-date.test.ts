import { afterEach, describe, expect, it, vi } from "vitest";
import { displayDate } from "./display-date.ts";

class OtherEngineFormat extends Intl.DateTimeFormat {
  override format() {
    return "another text";
  }

  override formatToParts(): Intl.DateTimeFormatPart[] {
    return [{ type: "literal", value: "another text" }];
  }
}

describe("displayDate", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("writes the same text when the engine's Intl formats a date differently, as Safari's does", () => {
    vi.stubGlobal("Intl", { DateTimeFormat: OtherEngineFormat });

    expect(displayDate("2026-12-04", "zh", "weekday")).toBe("12月4日周五");
    expect(displayDate("2026-12-04", "zh", "long")).toBe("2026年12月4日星期五");
    expect(displayDate("2026-09-16", "en", "weekday")).toBe("Wed 16 Sept");
  });
});
