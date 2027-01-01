import type {
  OwnCaseInput,
  PassCaseInput,
  WatchCaseInput,
} from "#src/fund/decisions/write-fetched-case.ts";
import type { SampleWriting } from "./sample-translations.ts";

/** The judgement on each company of the sample, by the company. */
export function sampleCases({ words: w, after }: SampleWriting) {
  const halden: OwnCaseInput = {
    symbol: "HLDG",
    conclusion: w(
      "Halden makes the large transformers that every new data centre waits for, and its factories are booked for two years.",
      "新数据中心都在等大型变压器，Halden 正好做这个，工厂订单已经排到两年后。",
    ),
    marketBelieves: w(
      "Orders are near their peak and will fall next year.",
      "订单快到顶了，明年会下降。",
    ),
    bet: w(
      "Orders stay above deliveries for at least another year, so prices keep rising and the profit on each transformer grows.",
      "至少还有一年，新订单会多于交付量，所以还能涨价，每台变压器赚得更多。",
    ),
    views: ["grid-bottleneck"],
    proof: w(
      "The next report shows new orders above deliveries again.",
      "下一份财报里，新订单还是多于交付量。",
    ),
    proofBy: after(34),
    wrongIf: [
      {
        condition: w(
          "New orders are lower than deliveries for one quarter",
          "有一个季度新订单少于交付量",
        ),
        checkBy: after(34),
      },
      {
        condition: w(
          "The profit on each sale falls below 17%",
          "利润率跌到 17% 以下",
        ),
        checkBy: null,
      },
    ],
    scenarios: {
      downside: { price: 66, by: after(200) },
      base: { price: 102, by: after(200) },
      upside: { price: 124, by: after(200) },
    },
    confidence: "high",
    mainRisk: "ai-spending-slows",
    bearCase: w(
      "Three customers give 40% of the orders. If one of them pauses, the queue looks much shorter.",
      "三家客户占了四成订单，只要有一家暂停，排队就短很多。",
    ),
    bearAnswer: w(
      "Each of them paid a deposit of 20%, and cities would take the free places within months.",
      "三家都付了两成定金；就算空出位置，几个月内也会被各地电网补上。",
    ),
  };
  const kestwick: OwnCaseInput = {
    symbol: "KSTW",
    conclusion: w(
      "Kestwick sells the optical parts that replace copper cables in data centres, and its costs fall faster than its prices.",
      "数据中心正在用光纤换掉铜线，Kestwick 就卖这种光模块，成本还比价格降得快。",
    ),
    marketBelieves: w(
      "Falling prices will eat the profit of every maker of optical parts.",
      "光模块一直降价，厂商都赚不到钱。",
    ),
    bet: w(
      "Kestwick makes its own lasers, so its costs keep falling faster than its prices.",
      "Kestwick 自己做激光器，成本会一直比价格降得快。",
    ),
    proof: w(
      "The profit on each sale stays above 38% while sales grow by a quarter.",
      "收入增长四分之一，毛利率还在 38% 以上。",
    ),
    proofBy: after(41),
    wrongIf: [
      {
        condition: w(
          "The profit on each sale falls below 35%",
          "毛利率跌到 35% 以下",
        ),
        checkBy: after(41),
      },
    ],
    scenarios: {
      downside: { price: 112, by: after(220) },
      base: { price: 174, by: after(220) },
      upside: { price: 212, by: after(220) },
    },
    confidence: "medium",
    mainRisk: "ai-spending-slows",
    bearCase: w(
      "Its largest customer is building a laser team of its own.",
      "它最大的客户正在自己组建激光器团队。",
    ),
    bearAnswer: w(
      "That needs three years at least, and the customer has just signed for two more.",
      "这至少要三年，而这家客户刚又签了两年合同。",
    ),
  };
  const corvane: OwnCaseInput = {
    symbol: "CVNE",
    conclusion: w(
      "Corvane's chips control the power inside a server, and each new server needs twice as many of them.",
      "Corvane 的芯片管服务器里的供电，新一代服务器每台要用的数量翻倍。",
    ),
    marketBelieves: w(
      "Power chips are a simple product that anyone can copy.",
      "供电芯片很简单，谁都能做。",
    ),
    bet: w(
      "Only two makers pass the heat tests of the new servers, and Corvane is one of them.",
      "只有两家通过了新服务器的散热测试，Corvane 是其中之一。",
    ),
    views: ["grid-bottleneck"],
    proof: w(
      "Server chips pass half of Corvane's sales.",
      "服务器芯片超过 Corvane 收入的一半。",
    ),
    proofBy: after(48),
    wrongIf: [
      {
        condition: w(
          "A third maker passes the heat tests",
          "有第三家通过散热测试",
        ),
        checkBy: null,
      },
      {
        condition: w(
          "Unsold stock covers more than five months of sales",
          "库存够卖五个月以上",
        ),
        checkBy: after(48),
      },
    ],
    scenarios: {
      downside: { price: 158, by: after(240) },
      base: { price: 228, by: after(240) },
      upside: { price: 266, by: after(240) },
    },
    confidence: "medium",
    mainRisk: "ai-spending-slows",
    bearCase: w(
      "The part of its sales that goes to cars is still shrinking.",
      "它卖给汽车行业的那部分收入还在下降。",
    ),
    bearAnswer: w(
      "Cars are now a quarter of sales, and the server part grows by more than that.",
      "汽车只剩四分之一，服务器的增长能补上。",
    ),
  };
  const meridia: OwnCaseInput = {
    symbol: "MRDX",
    conclusion: w(
      "Meridia puts small blood test machines in clinics and then sells them test kits every month.",
      "Meridia 把小型验血仪放进诊所，之后每个月都卖试剂。",
    ),
    marketBelieves: w(
      "It sells machines, so its sales jump up and down.",
      "它是卖仪器的，收入会忽高忽低。",
    ),
    bet: w(
      "Kits are already 71% of sales, so the income is as steady as a subscription.",
      "试剂已经占收入的 71%，收入像订阅一样稳定。",
    ),
    proof: w(
      "Kit sales grow by more than 12% for another half year.",
      "试剂收入再保持半年 12% 以上的增长。",
    ),
    proofBy: after(55),
    wrongIf: [
      {
        condition: w(
          "Each machine uses fewer kits than a year ago",
          "每台仪器用的试剂比一年前少",
        ),
        checkBy: after(55),
      },
    ],
    scenarios: {
      downside: { price: 52, by: after(260) },
      base: { price: 76, by: after(260) },
      upside: { price: 88, by: after(260) },
    },
    confidence: "medium",
    mainRisk: "insurers-pay-less",
    bearCase: w(
      "One insurer already asks for lower prices for clinic tests.",
      "已经有一家保险公司要求降低诊所检测的价格。",
    ),
    bearAnswer: w(
      "A clinic test still costs insurers less than a visit to the hospital.",
      "对保险来说，诊所检测还是比去一次医院便宜。",
    ),
  };
  const tarnholt: OwnCaseInput = {
    symbol: "TRNH",
    conclusion: w(
      "Tarnholt's software runs the maintenance of factories, and hardly any customer ever leaves it.",
      "很多工厂用 Tarnholt 的软件安排检修，用上以后几乎没有人换。",
    ),
    marketBelieves: w(
      "New AI tools will replace old business software.",
      "新的 AI 工具会取代老的企业软件。",
    ),
    bet: w(
      "Factories change this software last, because a mistake stops the machines. Tarnholt can add AI to it and charge more.",
      "软件一出错，机器就得停，所以工厂最不愿意换它。Tarnholt 可以自己加上 AI，再多收钱。",
    ),
    proof: w(
      "97% of customers renew, and a third of them buy the AI part.",
      "97% 的客户续约，其中三分之一买了 AI 功能。",
    ),
    proofBy: after(62),
    wrongIf: [
      {
        condition: w("Fewer than 94% of customers renew", "续约的客户不到 94%"),
        checkBy: after(62),
      },
    ],
    scenarios: {
      downside: { price: 98, by: after(250) },
      base: { price: 136, by: after(250) },
      upside: { price: 158, by: after(250) },
    },
    confidence: "medium",
    mainRisk: "ai-replaces-software",
    bearCase: w(
      "A customer can now write a simple version itself in a few weeks.",
      "现在客户花几周就能自己写一个简单版本。",
    ),
    bearAnswer: w(
      "A simple version has no record of ten years of repairs, and that record is what customers pay for.",
      "简单版本里没有十年的检修记录，而客户付钱买的就是这些记录。",
    ),
  };
  const juniper: OwnCaseInput = {
    symbol: "JNRW",
    conclusion: w(
      "Juniper Row sells brand clothes at half price, and does best when families watch their money.",
      "Juniper Row 半价卖名牌衣服，大家越省钱，它生意越好。",
    ),
    marketBelieves: w(
      "It has opened shops in every good place already.",
      "好位置都开过店了，没有增长空间。",
    ),
    bet: w(
      "Its small shops work in towns too, which leaves room for 300 more.",
      "它的小店在小城市也能赚钱，还能再开 300 家。",
    ),
    proof: w(
      "New shops in towns earn back their cost within two years.",
      "小城市的新店两年内回本。",
    ),
    proofBy: after(69),
    wrongIf: [
      {
        condition: w(
          "Sales in the same shops fall for two quarters",
          "老店销售额连续两个季度下降",
        ),
        checkBy: after(69),
      },
    ],
    scenarios: {
      downside: { price: 40, by: after(280) },
      base: { price: 57, by: after(280) },
      upside: { price: 66, by: after(280) },
    },
    confidence: "medium",
    mainRisk: "families-spend-less",
    bearCase: w(
      "Online shops sell the same brands at the same price.",
      "网店也卖一样的牌子，价格也一样。",
    ),
    bearAnswer: w(
      "Shipping and returns cost more than the profit on a cheap shirt.",
      "一件便宜衬衫赚的钱，还不够付运费和退货。",
    ),
  };
  const quillon: WatchCaseInput = {
    symbol: "QLLN",
    conclusion: w(
      "Quillon takes card payments for small shops and grows fast, but its price already assumes that this goes on.",
      "Quillon 帮小店收款，增长很快，但股价已经按一直这么快算了。",
    ),
    whyWatch: w(
      "Small shops stay with the company that handles their payments. At a lower price that would be a good holding.",
      "小店用惯了收款服务就不会换。价格低一些，它会是一笔好持仓。",
    ),
    waitingFor: [
      {
        condition: w(
          "The price falls below 80 dollars",
          "股价跌到 80 美元以下",
        ),
        checkBy: null,
      },
      {
        condition: w(
          "The next report shows fewer unpaid loans",
          "下一份财报里，收不回的贷款变少",
        ),
        checkBy: after(27),
      },
    ],
    scenarios: {
      downside: { price: 68, by: after(240) },
      base: { price: 98, by: after(240) },
      upside: { price: 118, by: after(240) },
    },
    confidence: "low",
  };
  const vesper: WatchCaseInput = {
    symbol: "VSRB",
    conclusion: w(
      "Vesper's warehouse robots work well, but only two customers have ordered more than a test.",
      "Vesper 的仓库机器人很好用，但只有两家客户在试用之后又下了单。",
    ),
    whyWatch: w(
      "If the tests become orders, sales could triple in two years.",
      "如果试用都变成订单，两年内收入可能是现在的三倍。",
    ),
    waitingFor: [
      {
        condition: w(
          "A third customer orders more than 100 robots",
          "有第三家客户订 100 台以上",
        ),
        checkBy: after(38),
      },
    ],
  };
  const brightmoor: PassCaseInput = {
    symbol: "BRMR",
    conclusion: w(
      "Brightmoor's planes are full, but fuel and pay rise faster than its ticket prices.",
      "Brightmoor 的飞机坐满了，但油价和工资涨得比票价快。",
    ),
    passReason: w(
      "An airline cannot choose its costs, and a rival on the same route sets its prices.",
      "航空公司决定不了成本，票价又受同一条航线的对手限制。",
    ),
    lookAgainIf: [
      w("A rival leaves two of its main routes", "有对手退出它的两条主要航线"),
    ],
  };
  const haldenNow: OwnCaseInput = {
    ...halden,
    conclusion: w(
      "Halden's order book grew again and it raised prices by 7%, so the fund keeps its largest holding.",
      "Halden 的订单又多了，还涨价 7%，所以继续当基金的第一大持仓。",
    ),
    scenarios: {
      downside: { price: 90, by: after(230) },
      base: { price: 121, by: after(230) },
      upside: { price: 136, by: after(230) },
    },
  };
  const corvaneNow: OwnCaseInput = {
    ...corvane,
    conclusion: w(
      "The shares fell because car makers order less, but server orders are on plan, so the fund keeps them and buys no more.",
      "股价下跌是因为车厂少下单，服务器订单还按计划走，所以继续拿着，先不加仓。",
    ),
    confidence: "low",
  };
  return {
    halden,
    haldenNow,
    kestwick,
    corvane,
    corvaneNow,
    meridia,
    tarnholt,
    juniper,
    quillon,
    vesper,
    brightmoor,
  };
}
