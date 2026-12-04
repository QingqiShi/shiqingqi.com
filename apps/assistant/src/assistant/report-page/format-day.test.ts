import { afterEach, describe, expect, it, vi } from "vitest";
import { makeDateLocale } from "../shell/make-date-locale.ts";
import { writeDate } from "../shell/write-date.ts";
import { formatListDay } from "./format-day.ts";

class OtherEngineFormat extends Intl.DateTimeFormat {
  override format() {
    return "another text";
  }

  override formatToParts(): Intl.DateTimeFormatPart[] {
    return [{ type: "literal", value: "another text" }];
  }
}

describe("a date on a page", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is the server's text in a browser whose Intl writes it another way, as Safari's does", () => {
    const zh = makeDateLocale("zh");
    const enGb = makeDateLocale("en-GB");
    vi.stubGlobal("Intl", {
      DateTimeFormat: OtherEngineFormat,
      Segmenter: Intl.Segmenter,
    });
    const listDay = (date: string, locale: typeof zh) =>
      formatListDay(date, locale).replaceAll(/⁠/g, "");

    expect(listDay("2026-12-04", zh)).toBe("12月4日周五");
    expect(listDay("2026-09-16", enGb)).toBe("Wed 16 Sept");
  });

  it.each(["zh", "en-GB", "en-US", "en-ZA"])(
    "is what the server's Intl writes in %s",
    (tag) => {
      const locale = makeDateLocale(tag);
      const listDay = new Intl.DateTimeFormat(tag, {
        weekday: "short",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      });
      const dateTime = new Intl.DateTimeFormat(tag, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZone: "UTC",
      });
      for (let day = 0; day < 365; day += 1) {
        const at = new Date(Date.UTC(2026, 0, 1 + day, day % 24, day % 60));
        const local = {
          year: at.getUTCFullYear(),
          month: at.getUTCMonth() + 1,
          day: at.getUTCDate(),
          hour: at.getUTCHours(),
          minute: at.getUTCMinutes(),
          second: 0,
        };
        expect(writeDate(local, "listDay", locale)).toBe(listDay.format(at));
        expect(writeDate(local, "dateTime", locale)).toBe(dateTime.format(at));
      }
    },
  );
});
