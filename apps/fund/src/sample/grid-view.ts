import type { ViewInput } from "#src/fund/decisions/write-view.ts";
import type { SampleWriting } from "./sample-translations.ts";

export function gridView({ words: w, after }: SampleWriting): ViewInput {
  return {
    name: "grid-bottleneck",
    title: w(
      "Power grids, not chips, decide how fast data centres grow",
      "数据中心能建多快，看电网，不看芯片",
    ),
    status: "held",
    claim: w(
      "For the next two years new data centres wait for transformers and grid connections. The companies that make this equipment can raise prices and stay sold out.",
      "今后两年，新的数据中心都在等变压器和并网。做这些设备的公司能涨价，产能也一直排满。",
    ),
    marketBelieves: w(
      "Investors look at chip makers first and treat grid equipment as a slow business.",
      "投资者先看芯片公司，觉得电网设备是增长很慢的生意。",
    ),
    lines: [
      {
        name: w("Waiting", "排队"),
        title: w(
          "New data centres wait years for power",
          "新数据中心要等好几年才有电",
        ),
        story: w(
          "A data centre is built in about a year, but its power connection takes three. So operators order transformers long before they need them, and pay to keep their place in the queue.",
          "数据中心一年左右就能盖好，接上电却要三年。所以运营方很早就订变压器，还愿意付钱占住排队的位置。",
        ),
        steps: ["demand", "queue", "orders-early"],
      },
      {
        name: w("Supply", "产能"),
        title: w(
          "Few factories can make large transformers",
          "能造大型变压器的工厂很少",
        ),
        story: w(
          "A new factory takes three years and skilled workers are rare. Supply grows about 6% a year while orders grow three times as fast, so makers can raise prices.",
          "建一座新厂要三年，熟练工人也难找。产能一年只增加 6% 左右，订单的增速是它的三倍，厂家就能涨价。",
        ),
        steps: ["slow-factories", "prices-rise"],
      },
    ],
    steps: [
      {
        id: "demand",
        label: w("Computers need more power", "算力更耗电"),
        area: w("Data centres", "数据中心"),
        figure: "+18%",
        step: w(
          "The power that data centres ask for grows 18% a year.",
          "数据中心申请的用电量每年增长 18%。",
        ),
        evidence: w(
          "The connection requests that three grid operators publish.",
          "三家电网公司公布的并网申请。",
        ),
        kind: "fact",
        push: "up",
      },
      {
        id: "queue",
        label: w("Connections take years", "并网要等几年"),
        area: w("Grids", "电网"),
        figure: w("3 years", "3 年"),
        step: w(
          "A new large customer waits about three years for a connection.",
          "新的大用户要等三年左右才能接上电。",
        ),
        evidence: w(
          "The waiting times in the same reports.",
          "同一批报告里的排队时间。",
        ),
        kind: "fact",
        push: "up",
      },
      {
        id: "orders-early",
        label: w("Customers order early", "客户提前下单"),
        area: w("Data centres", "数据中心"),
        step: w(
          "Operators order transformers two years ahead and pay a deposit.",
          "运营方提前两年订变压器，并付定金。",
        ),
        evidence: w(
          "Halden Grid's deposits doubled in a year.",
          "Halden Grid 收到的定金一年翻了一倍。",
        ),
        kind: "fact",
        push: "up",
      },
      {
        id: "slow-factories",
        label: w("Factories grow slowly", "工厂扩得慢"),
        area: w("Makers", "设备厂"),
        figure: "+6%",
        step: w(
          "The makers of large transformers add about 6% of capacity a year.",
          "大型变压器的产能每年增加大约 6%。",
        ),
        evidence: w(
          "The building plans of the four largest makers.",
          "四家最大厂商的扩产计划。",
        ),
        kind: "fact",
        push: "up",
      },
      {
        id: "prices-rise",
        label: w("Equipment prices rise", "设备涨价"),
        area: w("Makers", "设备厂"),
        figure: "+7%",
        step: w(
          "Makers raise prices about 7% a year and customers accept it.",
          "厂商每年涨价 7% 左右，客户也接受。",
        ),
        evidence: w(
          "A transformer is a small part of what a data centre costs.",
          "变压器只占数据中心造价的一小部分。",
        ),
        kind: "judgement",
        push: "up",
      },
    ],
    links: [
      {
        from: "demand",
        to: "queue",
        how: w(
          "Requests arrive faster than the grid can be built.",
          "申请来得比电网建得快。",
        ),
      },
      {
        from: "queue",
        to: "orders-early",
        how: w("Who orders late gets power late.", "下单晚，用上电就晚。"),
      },
      {
        from: "orders-early",
        to: "conclusion",
        how: w(
          "The makers are booked for two years.",
          "厂商的订单已经排到两年后。",
        ),
      },
      {
        from: "orders-early",
        to: "prices-rise",
        how: w(
          "Full order books give the makers the choice.",
          "订单满了，厂商才有得挑。",
        ),
      },
      {
        from: "slow-factories",
        to: "prices-rise",
        how: w(
          "No new supply arrives to hold prices down.",
          "没有新产能来压低价格。",
        ),
      },
      {
        from: "prices-rise",
        to: "conclusion",
        how: w(
          "Higher prices go almost entirely to profit.",
          "涨价的部分几乎全变成利润。",
        ),
      },
    ],
    ifWrong: {
      title: w(
        "Data centres find their power elsewhere",
        "数据中心从别处找到了电",
      ),
      story: w(
        "Operators build their own gas turbines beside the data centre and skip the queue. They then need fewer large transformers, and orders fall.",
        "运营方在数据中心旁边自建燃气发电，不再排队。大型变压器的需求变少，订单下降。",
      ),
      steps: [
        {
          id: "own-power",
          label: w("Operators make own power", "自己发电"),
          area: w("Data centres", "数据中心"),
          step: w(
            "More than a third of new sites plan their own power plant.",
            "超过三分之一的新项目计划自己发电。",
          ),
          evidence: w("It is about one in ten now.", "目前大约是十分之一。"),
          kind: "judgement",
          push: "down",
        },
      ],
      links: [
        {
          from: "own-power",
          to: "conclusion",
          how: w(
            "A site with its own power leaves the queue.",
            "自己有电的项目就不用排队。",
          ),
        },
      ],
    },
    weakest: {
      step: "prices-rise",
      why: w(
        "Large customers may buy together and refuse the next rise.",
        "大客户可能联合采购，拒绝下一次涨价。",
      ),
    },
    weighing: w(
      "Demand can slow, but the queue is three years long, so a slower year would not empty it.",
      "需求可能放慢，但队伍已经排了三年，慢一年也排不完。",
    ),
    signals: [
      {
        signal: w(
          "Halden Grid's new orders fall below its deliveries",
          "Halden Grid 的新订单少于交付量",
        ),
        checkBy: after(34),
      },
      {
        signal: w(
          "The wait for a connection gets shorter than two years",
          "并网等待时间缩短到两年以内",
        ),
        checkBy: after(92),
      },
    ],
    checkOn: after(270),
    confidence: "high",
    counterCase: w(
      "Spending on data centres can stop suddenly, and then the queue empties itself.",
      "数据中心的投资可能突然停下，那时队伍自己就散了。",
    ),
    counterAnswer: w(
      "Half of Halden's orders come from ordinary cities that replace old equipment.",
      "Halden 有一半订单来自普通城市更换老设备。",
    ),
  };
}
