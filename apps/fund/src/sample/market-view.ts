import type { ViewInput } from "#src/fund/decisions/write-view.ts";
import { MARKET_VIEW } from "#src/fund/runner/runner-tool-inputs.ts";
import type { SampleWriting } from "./sample-translations.ts";

/** The first version of the view of the whole market. */
export function firstMarketView({ words: w, after }: SampleWriting): ViewInput {
  return {
    ...marketView({ words: w, after }),
    title: w(
      "Share prices rise slowly, because good news is already paid for",
      "股价会慢慢涨，因为好消息已经算进价格里了",
    ),
    confidence: "low",
  };
}

export function marketView({ words: w, after }: SampleWriting): ViewInput {
  return {
    name: MARKET_VIEW,
    title: w(
      "Share prices keep rising, but only where profits rise too",
      "股市还会涨，但只涨利润也在涨的公司",
    ),
    status: "held",
    claim: w(
      "Over the next year the whole market rises about as fast as profits, and no faster. The gap between companies whose profits grow and the rest gets wider.",
      "今后一年，大盘的涨幅和利润的增幅差不多，不会更快。利润在增长的公司和其他公司，差距会越来越大。",
    ),
    marketBelieves: w(
      "Most investors expect lower interest rates to lift almost every share.",
      "多数投资者认为，利率下降会让几乎所有股票都涨。",
    ),
    fundDoes: w(
      "The fund stays mostly invested, holds six or seven companies with rising orders, and keeps about a tenth in cash.",
      "基金保持大部分资金在股票里，只持有六七家订单在增长的公司，留大约一成现金。",
    ),
    lines: [
      {
        name: w("Profits", "利润"),
        title: w(
          "Rising orders turn into rising profits",
          "订单变多，利润跟着涨",
        ),
        story: w(
          "Companies are still spending on power, computers and automation. The orders are signed, so next year's sales are fairly certain. Profits then carry share prices up at about the same pace.",
          "企业还在为电力、算力和自动化花钱。订单已经签了，明年的收入就比较有把握。利润会带着股价，以差不多的速度往上走。",
        ),
        steps: ["orders", "profits"],
      },
      {
        name: w("Value", "估值"),
        title: w(
          "Shares are dear, so rates help less than before",
          "股票已经不便宜，降息的帮助变小了",
        ),
        story: w(
          "Lower rates normally make investors pay more for each dollar of profit. This time they already pay a high price, so a cut mostly keeps prices where they are.",
          "利率下降时，投资者通常愿意为每一块钱利润付更多。这一次价格本来就高，降息多半只能让价格站稳。",
        ),
        steps: ["rates", "dear"],
      },
    ],
    steps: [
      {
        id: "orders",
        label: w("Companies order more", "企业下更多订单"),
        area: w("Companies", "企业"),
        figure: "+9%",
        step: w(
          "New orders for equipment are 9% above last year's.",
          "设备的新订单比去年多 9%。",
        ),
        evidence: w(
          "The order books in the latest reports of the companies the fund follows.",
          "基金关注的公司在最新财报里公布的订单。",
        ),
        kind: "fact",
        push: "up",
      },
      {
        id: "profits",
        label: w("Profits grow", "利润增长"),
        area: w("Companies", "企业"),
        figure: "+8%",
        step: w(
          "Profits grow about 8% over the next year.",
          "今后一年利润增长大约 8%。",
        ),
        evidence: w(
          "Most of these orders are delivered within twelve months.",
          "这些订单大多会在十二个月内交付。",
        ),
        kind: "judgement",
        push: "up",
      },
      {
        id: "rates",
        label: w("Interest rates come down", "利率下降"),
        area: w("Central bank", "央行"),
        step: w(
          "The central bank keeps cutting rates, one small step at a time.",
          "央行继续降息，每次降一点。",
        ),
        evidence: w(
          "Inflation has slowed for three months in a row.",
          "通胀连续三个月放缓。",
        ),
        kind: "judgement",
        push: "up",
      },
      {
        id: "dear",
        label: w("Shares are already dear", "股票已经不便宜"),
        area: w("Investors", "投资者"),
        figure: w("22x", "22 倍"),
        step: w(
          "Investors pay 22 dollars for each dollar of yearly profit, more than usual.",
          "投资者为每一块钱年利润付 22 块，比平时高。",
        ),
        evidence: w(
          "The fund's own table of prices and profits.",
          "基金自己整理的价格和利润表。",
        ),
        kind: "fact",
        push: "down",
      },
    ],
    links: [
      {
        from: "orders",
        to: "profits",
        how: w(
          "Signed orders become sales, and most costs are already fixed.",
          "签下的订单会变成收入，而大部分成本是固定的。",
        ),
      },
      {
        from: "profits",
        to: "conclusion",
        how: w(
          "Over a year, share prices follow profits.",
          "放在一年里看，股价跟着利润走。",
        ),
      },
      {
        from: "rates",
        to: "dear",
        how: w(
          "Lower rates keep a high price bearable.",
          "利率低，高价格才撑得住。",
        ),
      },
      {
        from: "dear",
        to: "conclusion",
        how: w(
          "A high price leaves little room for a rise beyond profits.",
          "价格已经高了，很难涨得比利润更快。",
        ),
      },
    ],
    ifWrong: {
      title: w(
        "Prices fall while profits still grow",
        "利润还在涨，股价却跌了",
      ),
      story: w(
        "Inflation comes back and rates stop falling. Investors then pay less for the same profit, and even good companies lose value for some months.",
        "通胀回来，利率不再下降。同样的利润，投资者愿意付的价钱变少，好公司也会跌上几个月。",
      ),
      steps: [
        {
          id: "inflation-back",
          label: w("Inflation comes back", "通胀回升"),
          area: w("Prices", "物价"),
          step: w(
            "Prices in the shops rise faster again for two months.",
            "物价连续两个月涨得更快。",
          ),
          evidence: w(
            "It has not happened. Energy costs would show it first.",
            "还没有发生。能源价格会最先显示出来。",
          ),
          kind: "judgement",
          push: "down",
        },
        {
          id: "rates-stop",
          label: w("Rates stop falling", "停止降息"),
          area: w("Central bank", "央行"),
          step: w(
            "The central bank says that it will wait.",
            "央行表示要再等等。",
          ),
          evidence: w("It has not happened.", "还没有发生。"),
          kind: "judgement",
          push: "down",
        },
      ],
      links: [
        {
          from: "inflation-back",
          to: "rates-stop",
          how: w(
            "The central bank cannot cut while prices speed up.",
            "物价加速时，央行没法降息。",
          ),
        },
        {
          from: "rates-stop",
          to: "conclusion",
          how: w(
            "Without cuts, 22 times profit looks too much.",
            "不降息，22 倍的价格就显得太高。",
          ),
        },
      ],
    },
    weakest: {
      step: "profits",
      why: w(
        "Customers can still delay an order that they have signed.",
        "签了的订单，客户还是可以推迟。",
      ),
    },
    weighing: w(
      "The orders are signed and the rate cuts are only expected, so profits count for more than rates.",
      "订单已经签了，降息只是预期，所以利润比利率更重要。",
    ),
    signals: [
      {
        signal: w(
          "New orders fall below last year's level for two months",
          "新订单连续两个月低于去年",
        ),
        checkBy: after(41),
      },
      {
        signal: w(
          "Inflation speeds up for two months in a row",
          "通胀连续两个月加快",
        ),
        checkBy: after(55),
      },
    ],
    checkOn: after(180),
    confidence: "medium",
    counterCase: w(
      "Everyone can see these orders, so the price may already include all of the growth.",
      "订单大家都看得到，增长可能已经全算进价格里了。",
    ),
    counterAnswer: w(
      "That is true for the whole market. It is why the fund holds a few companies and not the index.",
      "对整个大盘来说确实如此，所以基金只挑几家公司，不买指数。",
    ),
  };
}
