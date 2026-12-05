import { describe, expect, it } from "vitest";
import { plainText } from "./plain-text.ts";

describe("plainText", () => {
  it("keeps every line of a long text under its key, apart from the keys after it", () => {
    expect(
      plainText({ rationale: "Buy.\n\nkey: not a field", symbol: "AAPL" }),
    ).toBe("rationale: |\n  Buy.\n\n  key: not a field\nsymbol: AAPL");
  });

  it("keeps the columns of a table when a value holds a bar", () => {
    expect(
      plainText([
        { name: "a|b", size: 1 },
        { name: "c", size: null },
      ]),
    ).toBe("| name | size |\n|---|---|\n| a\\|b | 1 |\n| c | null |");
  });
});
