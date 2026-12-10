import { describe, expect, it } from "vitest";
import { analystId, RESERVED_AGENT_IDS, AGENT_ID } from "./analyst-id.ts";

const none = new Set<string>();

describe("analystId", () => {
  it("makes the id from the name, in lowercase ASCII letters, digits and dashes", () => {
    expect(analystId("Semiconductors Analyst", none)).toBe(
      "analyst-semiconductors",
    );
    expect(analystId("  Énergie & Matières (EU) ", none)).toBe(
      "analyst-energie-matieres-eu",
    );
  });

  it("ends a long id at a whole word", () => {
    expect(
      analystId("Analyst - Technology & Communication Services", none),
    ).toBe("analyst-technology-communication");
    expect(
      analystId("Equity Research Analyst (screening and fundamentals)", none),
    ).toBe("analyst-equity-research-screening");
    expect(analystId("Devil's Advocate Analyst", none)).toBe(
      "analyst-devils-advocate",
    );
  });

  it("never gives an id the fund has had, a dismissed analyst's included", () => {
    const taken = new Set(["analyst-banks", "analyst-banks-2"]);
    expect(analystId("Banks", taken)).toBe("analyst-banks-3");
  });

  it("numbers the analyst when the name gives nothing usable", () => {
    expect(analystId("半导体分析师", none)).toBe("analyst-1");
    expect(analystId("---", new Set(["analyst-1"]))).toBe("analyst-2");
  });

  it("gives an agent id that no reserved id and no rule of the folders can clash with, however long or odd the name", () => {
    for (const name of [
      "pm",
      "Owner",
      "x".repeat(500),
      "A very long name for an analyst who covers far too much ---",
      "../../etc",
    ]) {
      const id = analystId(name, none);
      expect(id).toMatch(AGENT_ID);
      expect(RESERVED_AGENT_IDS.has(id)).toBe(false);
      expect(id.length).toBeLessThanOrEqual(40);
      expect(id.endsWith("-")).toBe(false);
    }
  });
});
