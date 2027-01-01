import { gridView } from "./grid-view.ts";
import { firstMarketView, marketView } from "./market-view.ts";
import { sampleCases } from "./sample-cases.ts";
import type { SampleManager } from "./sample-player.ts";
import type { SampleWriting } from "./sample-translations.ts";

export interface SampleSession {
  /** How many trading days before the sample's last session it takes place. */
  daysBefore: number;
  /** What the session cost, in USD at list price. */
  costUsd: number;
  work: (manager: SampleManager) => Promise<void>;
  summary: string;
}

/** The sessions of the sample fund, the oldest first. */
export function sampleSessions(writing: SampleWriting): SampleSession[] {
  const { words: w, after } = writing;
  const cases = sampleCases(writing);
  return [
    {
      daysBefore: 84,
      costUsd: 9.4,
      work: async (manager) => {
        await manager.note(
          w(
            "The fund starts with cash only. First I write down what I think about the whole market, then I look for companies whose orders are already signed.",
            "基金现在只有现金。我先写下对大盘的判断，再找订单已经签好的公司。",
          ),
        );
        await manager.view(firstMarketView(writing));
        await manager.view(gridView(writing));
        await manager.own(cases.halden);
        await manager.own(cases.kestwick);
        await manager.buy("HLDG", 48);
        await manager.buy("KSTW", 29);
      },
      summary: w(
        "The first two holdings are Halden Grid and Kestwick Optics. Both sell what new data centres cannot do without. The rest stays in cash until I find a third idea that is as good.",
        "先买了两家：Halden Grid 和 Kestwick Optics，新数据中心都离不开它们的产品。其余先留现金，等找到第三个同样好的想法。",
      ),
    },
    {
      daysBefore: 77,
      costUsd: 7.1,
      work: async (manager) => {
        await manager.own(cases.corvane);
        await manager.buy("CVNE", 15);
        await manager.watch(cases.quillon);
      },
      summary: w(
        "Bought Corvane Semiconductor, a small position, because it shares its main risk with the first two. Quillon Payments is a good company at too high a price, so I only watch it.",
        "买了一点 Corvane Semiconductor，它和前两家怕的是同一件事，所以买得不多。Quillon Payments 公司不错，但太贵，先只关注。",
      ),
    },
    {
      daysBefore: 69,
      costUsd: 8.2,
      work: async (manager) => {
        await manager.note(
          w(
            "Three holdings depend on data centres. I want one that does not care about them.",
            "三家都靠数据中心，我想找一家和它无关的。",
          ),
        );
        await manager.own(cases.meridia);
        await manager.buy("MRDX", 44);
        await manager.pass(cases.brightmoor);
      },
      summary: w(
        "Bought Meridia Diagnostics. Clinics buy its test kits every month, whatever happens to data centres. Passed on Brightmoor Airlines, because it cannot control its costs.",
        "买了 Meridia Diagnostics，不管数据中心怎么样，诊所每个月都要买它的试剂。放弃 Brightmoor Airlines，因为它控制不了成本。",
      ),
    },
    {
      daysBefore: 52,
      costUsd: 7.8,
      work: async (manager) => {
        await manager.own(cases.tarnholt);
        await manager.buy("TRNH", 21);
      },
      summary: w(
        "Bought Tarnholt Software after its shares fell with the whole sector. Factories hardly ever replace this kind of software.",
        "整个软件行业在跌，趁机买了 Tarnholt Software。工厂几乎不会换掉这种软件。",
      ),
    },
    {
      daysBefore: 44,
      costUsd: 6.9,
      work: async (manager) => {
        await manager.buy("HLDG", 20);
      },
      summary: w(
        "Kestwick's costs fall faster than its prices, so I keep it. Halden got cheaper while its orders grew, and I bought 20 more shares.",
        "Kestwick 的成本降得比价格快，继续拿着。Halden 订单在涨，股价反而便宜了，又买了 20 股。",
      ),
    },
    {
      daysBefore: 35,
      costUsd: 7.5,
      work: async (manager) => {
        await manager.own(cases.juniper);
        await manager.buy("JNRW", 44);
      },
      summary: w(
        "Bought Juniper Row, which does well when families save. That balances a fund that mostly lives from company spending.",
        "买了 Juniper Row，大家省钱时它生意更好，正好平衡基金里那些靠企业花钱的公司。",
      ),
    },
    {
      daysBefore: 19,
      costUsd: 7.2,
      work: async (manager) => {
        await manager.watch(cases.vesper);
      },
      summary: w(
        "No trades. I watch Vesper Robotics and wait for a third large customer.",
        "没有交易。开始关注 Vesper Robotics，等它的第三家大客户。",
      ),
    },
    {
      daysBefore: 11,
      costUsd: 6.1,
      work: async (manager) => {
        await manager.own(cases.corvaneNow);
      },
      summary: w(
        "Corvane fell because car makers order less. Its server orders are on plan, so I keep the shares, but I am less sure than before and buy no more.",
        "车厂少下单，Corvane 跌了。服务器订单还按计划走，所以继续拿着，但把握没有以前大，不再加仓。",
      ),
    },
    {
      daysBefore: 5,
      costUsd: 6.4,
      work: async (manager) => {
        await manager.buy("MRDX", 18);
      },
      summary: w(
        "Only one clinic in five has a test machine, so Meridia has a long way to grow. Bought 18 more shares.",
        "五家诊所里只有一家有检测仪，Meridia 还有很大的增长空间。又买了 18 股。",
      ),
    },
    {
      daysBefore: 0,
      costUsd: 8.7,
      work: async (manager) => {
        await manager.note(
          w(
            "Halden published its report this morning. I read it first, because it is the largest holding.",
            "Halden 今早发了财报。它是第一大持仓，我先看它。",
          ),
        );
        await manager.own(cases.haldenNow);
        await manager.note(
          w(
            "Orders were 1.3 times deliveries, and prices rose by 7%. Both are what the case expected.",
            "新订单是交付量的 1.3 倍，价格涨了 7%，都和我之前的判断一致。",
          ),
        );
        await manager.view(marketView(writing));
        await manager.cash(
          w(
            "About a tenth stays in cash. Three holdings share one risk, and the cash lets me buy when that risk scares everyone else.",
            "大约一成留作现金。有三家持仓怕同一件事，等别人被它吓到时，我才有钱买。",
          ),
          after(60),
        );
        await manager.note(
          w(
            "No order today. Nothing on the watch list has reached its price, and the holdings are the size I want.",
            "今天不下单。关注的股票都还没到想买的价格，现有持仓的大小也合适。",
          ),
        );
      },
      summary: w(
        "Halden's orders grew again and it raised prices, so the largest holding stays. I am a little more confident about the market than four months ago. No trades today: about a tenth of the fund waits in cash.",
        "Halden 订单又多了，还涨了价，第一大持仓不动。对大盘比四个月前更有把握一点。今天没有交易，大约一成现金先等机会。",
      ),
    },
  ];
}
