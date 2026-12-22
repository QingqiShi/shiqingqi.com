import { describe, expect, it } from "vitest";
import { leadSentence } from "./lead-sentence.ts";

describe("leadSentence", () => {
  it("ends at the first sentence that says enough", () => {
    expect(
      leadSentence(
        "The market prices Acme as a cable company. It sells software now.",
      ),
    ).toBe("The market prices Acme as a cable company.");
    expect(
      leadSentence(
        "市场把它当作一家卖线缆的公司来估值，没有看到软件收入。它今年的利润会翻倍。",
      ),
    ).toBe("市场把它当作一家卖线缆的公司来估值，没有看到软件收入。");
  });

  it("adds the next sentence to a short first one", () => {
    expect(
      leadSentence(
        "今天没有交易。两笔订单都没有成交，明天继续挂着，价格不变。第三句。",
      ),
    ).toBe("今天没有交易。两笔订单都没有成交，明天继续挂着，价格不变。");
  });

  it("does not end inside a number or a short form", () => {
    expect(
      leadSentence(
        "Growth of 13.5% a year in the U.S. Medicare market is what Acme Inc. Holders expect by 2028. It will be more.",
      ),
    ).toBe(
      "Growth of 13.5% a year in the U.S. Medicare market is what Acme Inc. Holders expect by 2028.",
    );
  });

  it("leaves out headings and markdown marks", () => {
    expect(
      leadSentence(
        "## Today\n\n**Bought** two shares of [Acme](https://acme.example) at the limit price. More below.\n\n- One",
      ),
    ).toBe("Bought two shares of Acme at the limit price.");
  });

  it("gives a text without a sentence end whole", () => {
    expect(leadSentence("- Bought Acme\n- Sold Beta")).toBe("Bought Acme");
  });
});
