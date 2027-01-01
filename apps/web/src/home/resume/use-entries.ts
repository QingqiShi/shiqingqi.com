import { t } from "@tuja/i18n";
import { monthIndex } from "./month-index.ts";
import type { Entry } from "./types.ts";

/** Where I worked and studied, each list from the newest to the oldest. */
export function useEntries() {
  const jobs: Entry[] = [
    {
      id: "citadel",
      from: monthIndex(2021, 8),
      place: "Citadel",
      roles: [
        {
          title: t({ en: "Software Engineer", zh: "软件工程师" }),
          dates: t({ en: "Aug 2021 – now", zh: "2021年8月至今" }),
        },
      ],
      work: [
        {
          team: t({ en: "People systems", zh: "人事系统" }),
          points: [
            t({
              en: "Moved from front end to full stack, building with AI every day.",
              zh: "从前端转为全栈，日常用 AI 开发。",
            }),
            t({
              en: "Built interview summaries for the firm's recruitment platform: it takes the transcript from Zoom and drafts the evaluation notes. In the live companion, the interviewer jots down quick notes as they talk. A compliance check removes sensitive information, or sends it to the compliance team to review.",
              zh: "为公司的招聘平台做了面试总结：读取 Zoom 面试的文字记录，生成评估笔记。面试官可以在“实时助手”里随手记，“合规检查”会自动去掉敏感信息，或转给合规团队审核。",
            }),
            t({
              en: "Next, a dozen HR applications become one portal, and key processes such as year-end goal setting move in-house.",
              zh: "接下来，把十几个 HR 应用合成一个门户，并把年终目标设定等关键流程从外部产品改为自研。",
            }),
          ],
        },
        {
          team: t({ en: "Credit", zh: "信用业务" }),
          points: [
            t({
              en: "Worked on a highly customisable dashboard platform, mostly on its charts: connected Credit data, extended the charting libraries, and added features such as click to plot.",
              zh: "开发高度可定制的看板平台，主要负责图表：接入信用业务的数据，扩展平台的图表库，加入“点击即绘图”等功能。",
            }),
          ],
        },
        {
          team: "GFI",
          points: [
            t({
              en: "Led a redesign of the order management system, where investment professionals submit, route and book orders.",
              zh: "主导订单管理系统的重新设计，投资人员用它下单、路由、管理和入账。",
            }),
            t({
              en: "Led the pre-trade analytics tool, which replaced the old Excel tools.",
              zh: "主导盘前分析工具，取代了旧的 Excel 工具。",
            }),
            t({
              en: "Migrated and extended the reporting framework: more than 940 reports, about 1,800 views a month.",
              zh: "迁移并扩展报表框架：940 多份报表，每月约 1800 次浏览。",
            }),
            t({
              en: "Raised the test coverage of the risk and P&L dashboard, used daily by over 300 people, from 50% to 90%.",
              zh: "每天有 300 多人使用的风险与盈亏看板，牵头把测试覆盖率从 50% 提高到 90%。",
            }),
          ],
        },
        {
          team: t({ en: "Design system", zh: "设计系统" }),
          points: [
            t({
              en: "Started and led the design system of the whole firm: shared tokens and components, used by 8 teams in 166 applications.",
              zh: "发起并牵头全公司的设计系统：统一的设计令牌和组件，8 个团队的 166 个应用在用。",
            }),
          ],
        },
      ],
    },
    {
      id: "spotify",
      from: monthIndex(2019, 7),
      to: monthIndex(2021, 8),
      place: "Spotify",
      roles: [
        {
          title: t({ en: "Software Engineer II", zh: "软件工程师 II" }),
          dates: t({
            en: "Sep 2020 – Aug 2021",
            zh: "2020年9月 – 2021年8月",
          }),
        },
        {
          title: t({ en: "Software Engineer", zh: "软件工程师" }),
          dates: t({
            en: "Jul 2019 – Sep 2020",
            zh: "2019年7月 – 2020年9月",
          }),
        },
      ],
      work: [
        {
          points: [
            t({
              en: "Built a campaign platform from scratch. Local marketing teams used it for landing pages that got millions of views.",
              zh: "从零做出广告活动管理平台，各地市场团队用它发布落地页，带来数百万次浏览。",
            }),
            t({
              en: "Made a dependency tool in a hack week, which automated updates for over 1,000 internal projects.",
              zh: "在黑客周做出依赖管理工具，让 1000 多个内部项目的更新自动化。",
            }),
            t({
              en: "Contributed to the Encore component library and the Web Enrichment Platform.",
              zh: "参与 Encore 组件库和 Web Enrichment Platform 的建设。",
            }),
          ],
        },
      ],
    },
    {
      id: "wunderman",
      from: monthIndex(2017, 9),
      to: monthIndex(2019, 7),
      place: "Wunderman Thompson Commerce",
      roles: [
        {
          title: t({ en: "Front-end Developer", zh: "前端开发" }),
          dates: t({
            en: "Sep 2017 – Jul 2019",
            zh: "2017年9月 – 2019年7月",
          }),
        },
      ],
      work: [
        {
          points: [
            t({
              en: "Rebuilt and redesigned three high-traffic online shops, and was front-end tech lead for a time.",
              zh: "参与三个高流量电商网站的重建和重新设计，其间担任过前端技术负责人。",
            }),
          ],
        },
      ],
    },
  ];
  const education: Entry[] = [
    {
      id: "bristol",
      from: monthIndex(2016, 9),
      to: monthIndex(2018, 1),
      place: t({ en: "University of Bristol", zh: "布里斯托大学" }),
      roles: [
        {
          title: t({
            en: "MSc Advanced Computing, Creative Technology",
            zh: "高级计算机（创新技术）理学硕士",
          }),
          dates: t({
            en: "Sep 2016 – Jan 2018, Merit",
            zh: "2016年9月 – 2018年1月，优等",
          }),
        },
      ],
      work: [
        {
          points: [
            t({
              en: "Web development, graphics, animation and robotics.",
              zh: "网络开发、图形学、动画、机器人。",
            }),
          ],
        },
      ],
    },
    {
      id: "nottingham",
      from: monthIndex(2013, 9),
      to: monthIndex(2016, 7),
      place: t({ en: "University of Nottingham", zh: "诺丁汉大学" }),
      roles: [
        {
          title: t({
            en: "BSc Hons Computer Science",
            zh: "计算机科学荣誉理学学士",
          }),
          dates: t({
            en: "Sep 2013 – Jul 2016, First-class Honours",
            zh: "2013年9月 – 2016年7月，一等荣誉",
          }),
        },
      ],
      work: [
        {
          points: [
            t({
              en: "Data structures, algorithms, databases, security and networks. IT officer of the Chinese Students and Scholars Association.",
              zh: "数据结构、算法、数据库、信息安全、网络。中国学生学者联谊会 IT 部长。",
            }),
          ],
        },
      ],
    },
    {
      id: "altrincham",
      from: monthIndex(2011, 9),
      to: monthIndex(2013, 7),
      place: t({
        en: "Altrincham Grammar School for Boys",
        zh: "奥尔特灵厄姆男子文法学校",
      }),
      roles: [
        {
          title: t({ en: "A-Levels", zh: "A-Levels" }),
          dates: t({
            en: "Sep 2011 – Jul 2013, A*AAB",
            zh: "2011年9月 – 2013年7月，A*AAB",
          }),
        },
      ],
      work: [
        {
          points: [
            t({
              en: "Computing, mathematics, Chinese and physics.",
              zh: "计算机、数学、中文、物理。",
            }),
          ],
        },
      ],
    },
  ];

  return { jobs, education };
}
