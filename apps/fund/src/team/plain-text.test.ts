import { describe, expect, it } from "vitest";
import { plainText } from "./plain-text.ts";

describe("plainText", () => {
  it("keeps a text of several lines under its own key, even when a line looks like a key", () => {
    expect(
      plainText({ rationale: "Buy.\n\nkey: not a field", symbol: "AAPL" }),
    ).toBe("rationale: |\n  Buy.\n\n  key: not a field\nsymbol: AAPL");
  });

  it("keeps the columns of a table when a value contains a `|`", () => {
    expect(
      plainText([
        { name: "a|b", size: 1 },
        { name: "c", size: null },
      ]),
    ).toBe("| name | size |\n|---|---|\n| a\\|b | 1 |\n| c | null |");
  });
});
