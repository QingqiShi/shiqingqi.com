import { addDays } from "../ledger/add-days.ts";

/** The view that a rehearsal writes, as `write_view` takes it. `mark` starts each text that has room for it. */
export function rehearsalView(name: string, date: string, mark: string) {
  return {
    name,
    title: `${mark} New products bring new revenue`,
    status: "held",
    claim: `${mark} New products bring a quarter of revenue within three years.`,
    marketBelieves: `${mark} Prices imply growth at the rate of the economy.`,
    steps: [
      {
        id: "research",
        label: "[no model] More research",
        area: "Companies",
        step: `${mark} Research spending rises each year.`,
        evidence: `${mark} The annual reports.`,
        kind: "fact",
        push: "up",
      },
      {
        id: "new-buyers",
        label: "[no model] New buyers order",
        area: "Customers",
        step: `${mark} The new products reach new buyers.`,
        evidence: `${mark} Early orders.`,
        kind: "judgement",
        push: "up",
      },
    ],
    links: [
      {
        from: "research",
        to: "new-buyers",
        how: `${mark} The spending goes to products for other uses.`,
      },
      {
        from: "new-buyers",
        to: "conclusion",
        how: `${mark} Their orders are new revenue.`,
      },
    ],
    lines: [
      {
        name: "Research",
        title: `${mark} Research brings new products`,
        story: `${mark} Research spending rises, so new products come.`,
        steps: ["research", "new-buyers"],
      },
      {
        name: "Buyers",
        title: `${mark} New buyers want them`,
        story: `${mark} The first orders came from new buyers.`,
        steps: ["new-buyers"],
      },
    ],
    ifWrong: {
      title: `${mark} Revenue stays as it is`,
      story: `${mark} If research is cut, no new product comes.`,
      steps: [
        {
          id: "research-cut",
          label: "[no model] Budgets are cut",
          area: "Companies",
          step: `${mark} The companies cut research.`,
          evidence: `${mark} The last downturn.`,
          kind: "judgement",
          push: "down",
        },
      ],
      links: [
        {
          from: "research-cut",
          to: "conclusion",
          how: `${mark} There is nothing new to sell.`,
        },
      ],
    },
    weakest: {
      step: "new-buyers",
      why: `${mark} New buyers may not come.`,
    },
    weighing: `${mark} Nothing keeps the new products from selling.`,
    signals: [
      {
        signal: `${mark} New product revenue below 5% next year`,
        checkBy: addDays(date, 120),
      },
    ],
    checkOn: addDays(date, 3 * 365),
    confidence: "medium",
    counterCase: `${mark} Most launches fail.`,
    counterAnswer: `${mark} These sell to existing customers.`,
  };
}
