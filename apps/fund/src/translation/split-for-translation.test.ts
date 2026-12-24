import { describe, expect, it } from "vitest";
import {
  PART_LENGTH,
  hasEnglishSentence,
  needsNoTranslation,
  splitForTranslation,
} from "./split-for-translation.ts";

function sections(count: number) {
  return Array.from(
    { length: count },
    (_, i) =>
      `## Section ${String(i)}\n\n${"A sentence about widgets. ".repeat(12)}`,
  ).join("\n\n");
}

describe("splitForTranslation", () => {
  it("keeps a short text whole", () => {
    expect(splitForTranslation("One line.\n\nTwo.")).toEqual([
      "One line.\n\nTwo.",
    ]);
  });

  it("splits a long text into parts that join back to it, each with its heading", () => {
    const text = sections(60);
    const parts = splitForTranslation(text);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join("\n\n")).toBe(text);
    for (const part of parts) {
      expect(part.length).toBeLessThanOrEqual(PART_LENGTH);
      expect(part.startsWith("## Section")).toBe(true);
    }
  });

  it("never splits inside a code block", () => {
    const code = ["```", ...Array.from({ length: 40 }, () => "x = 1\n"), "```"];
    const text = `${sections(30)}\n\n${code.join("\n")}\n\n${sections(30)}`;
    for (const part of splitForTranslation(text)) {
      expect((part.match(/```/g) ?? []).length % 2).toBe(0);
    }
  });
});

describe("needsNoTranslation", () => {
  it("skips text that is already Chinese or has no words", () => {
    expect(needsNoTranslation("减持 XYZ 至 4%，FY26 指引不变")).toBe(true);
    expect(needsNoTranslation("12.5% / 3.1%")).toBe(true);
  });

  it("translates English, also under a Chinese heading", () => {
    expect(needsNoTranslation("Trim XYZ to 4%")).toBe(false);
    expect(needsNoTranslation("Done.")).toBe(false);
    expect(
      needsNoTranslation("**下单理由**\n\nMargins recover next year."),
    ).toBe(false);
  });
});

describe("hasEnglishSentence", () => {
  it("finds an English text that was repeated beside its translation", () => {
    expect(
      hasEnglishSentence(
        "以下是译文：\n\nNo widgets were sold today because the shop was closed for repairs.",
      ),
    ).toBe(true);
  });

  it("leaves names, terms and code in a Chinese text alone", () => {
    expect(
      hasEnglishSentence(
        "Widget Holdings Group 的 free cash flow yield 是 4%，见 `the note about how we count the widgets sold`。",
      ),
    ).toBe(false);
  });
});
