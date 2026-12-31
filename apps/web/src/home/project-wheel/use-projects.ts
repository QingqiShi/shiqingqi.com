import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { AGENTS_ORIGIN } from "#src/agents-origin.mjs";
import { BUDDY_ORIGIN } from "#src/buddy-origin.mjs";
import { FINANCE_ORIGIN } from "#src/finance-origin.mjs";
import { FUND_ORIGIN } from "#src/fund-origin.mjs";
import { PROJECT_MARKS, type ProjectId } from "#src/home/project-marks.ts";
import { TRIPS_ORIGIN } from "#src/trips-origin.mjs";

interface ProjectText {
  href: string;
  name: string;
  /** One line under the recording. */
  line: string;
  /** What it does, and who can use it, on the back of the card. */
  details: string[];
}

/** The projects in their order on the wheel, with what the page says of each. */
export function useProjects() {
  const locale = useLocale();
  const texts: Record<ProjectId, ProjectText> = {
    finance: {
      href: `${FINANCE_ORIGIN}${getLocalePath("/", locale)}`,
      name: t({ en: "Finance", zh: "家庭账本" }),
      line: t({
        en: "All of a household's money in one place.",
        zh: "一家人的钱，记在一处。",
      }),
      details: [
        t({
          en: "Accounts, spending and net worth side by side. Connect a bank, and its transactions come in by themselves.",
          zh: "账户、开支和净资产放在一起看。连上银行，流水会自己进来。",
        }),
        t({
          en: "AI sorts each one into a category, and a report comes every Monday.",
          zh: "AI 给每一笔归类，每周一有一份周报。",
        }),
        t({
          en: "Made for my own home. You can sign up, or try a made-up household first.",
          zh: "本来是给自己家做的。你也可以注册，或者先进一个虚构的家庭看看。",
        }),
      ],
    },
    trips: {
      href: `${TRIPS_ORIGIN}${getLocalePath("/", locale)}`,
      name: t({ en: "Trips", zh: "旅行计划" }),
      line: t({
        en: "One itinerary for everyone on the trip.",
        zh: "同行的人，看同一份行程。",
      }),
      details: [
        t({
          en: "Flights, places, food and lodging, day by day. It opens offline after one visit.",
          zh: "航班、景点、餐厅和住宿按天排好。打开过一次，离线也能看。",
        }),
        t({
          en: "Invite the others, and everyone can edit. Or tell the assistant what to change.",
          zh: "邀请同伴进来，大家都能改。也可以告诉助手想怎么改，让它动手。",
        }),
        t({
          en: "Anyone can sign up. A trip shows only to its members.",
          zh: "谁都可以注册。行程只有同行的人看得到。",
        }),
      ],
    },
    movies: {
      href: getLocalePath("/movie-database", locale),
      name: t({ en: "Movie Database", zh: "影视数据库" }),
      line: t({
        en: "Ask AI what to watch tonight.",
        zh: "今晚看什么，问问 AI。",
      }),
      details: [
        t({
          en: "Tell it what you like. It suggests films and shows, says where they stream, and sums up the reviews.",
          zh: "说说你的口味，它会推荐电影和剧集，告诉你在哪儿能看，还能总结影评。",
        }),
        t({
          en: "Or browse on your own, by genre and rating. The data comes from TMDB.",
          zh: "也可以按类型和评分自己逛。数据来自 TMDB。",
        }),
        t({ en: "No account needed.", zh: "不用注册。" }),
      ],
    },
    buddy: {
      href: `${BUDDY_ORIGIN}${getLocalePath("/", locale)}`,
      name: t({ en: "Buddy", zh: "搭子" }),
      line: t({
        en: "A sprout that lives in Claude Code.",
        zh: "养在 Claude Code 里的一棵小苗。",
      }),
      details: [
        t({
          en: "It grows with every token that Claude Code uses, from a seed to a golden tree. Your phone shows it live.",
          zh: "Claude Code 每用掉一点 token，它就长一点，从种子长到金色的树。手机上能实时看它。",
        }),
        t({
          en: "Its mood follows your usage limits and merged pull requests.",
          zh: "心情跟着用量限额和合并的 PR 走。",
        }),
        t({
          en: "To grow your own, install it on a Mac. To pat this one, pay it a visit.",
          zh: "在 Mac 上装好，就能养一棵自己的。只想摸摸它，点开就行。",
        }),
      ],
    },
    agents: {
      href: `${AGENTS_ORIGIN}${getLocalePath("/", locale)}`,
      name: t({ en: "Agents", zh: "智能体" }),
      line: t({
        en: "Edit AI agents without a deployment.",
        zh: "改 AI 智能体，不用重新部署。",
      }),
      details: [
        t({
          en: "Change a prompt, a skill or the model on a web page. Your app uses it the next time the agent runs.",
          zh: "在网页上改提示词、技能，或者换个模型，你的应用下次运行就会用上。",
        }),
        t({
          en: "Every earlier version stays, one press away.",
          zh: "每个旧版本都留着，随时换回去。",
        }),
        t({
          en: "Anyone can sign up and connect an app. It never sees the conversations.",
          zh: "谁都可以注册，接入自己的应用。对话内容不会经过这里。",
        }),
      ],
    },
    fund: {
      href: `${FUND_ORIGIN}${getLocalePath("/", locale)}`,
      name: t({ en: "Paper Fund", zh: "模拟基金" }),
      line: t({
        en: "An AI manager runs a paper portfolio.",
        zh: "AI 当基金经理，管一个模拟盘。",
      }),
      details: [
        t({
          en: "One AI manager studies the market and decides what to buy and sell. One helper does research, and another argues against each idea.",
          zh: "一个 AI 经理研究市场，决定买什么、卖什么。两个帮手，一个查资料，一个专门唱反调。",
        }),
        t({
          en: "It writes down every judgement, and cannot reword it later.",
          zh: "每个判断都要写下来，过后不能改口。",
        }),
        t({
          en: "My own experiment, so the site is only open to me.",
          zh: "这是我自己的实验，网站只对我开放。",
        }),
      ],
    },
    "student-loan": {
      href: "https://studentloanstudy.uk/",
      name: t({ en: "Student Loan Calculator", zh: "学生贷款计算器" }),
      line: t({
        en: "What a UK student loan really costs.",
        zh: "英国学生贷款，到底要还多少。",
      }),
      details: [
        t({
          en: "Enter your salary and balance to see what you will repay, when it ends, and how much is interest.",
          zh: "填上收入和贷款余额，就知道总共要还多少、哪年还完、利息占多少。",
        }),
        t({
          en: "It also compares paying early with investing the money.",
          zh: "还能比一比：提前还款，还是拿去投资。",
        }),
        t({
          en: "Free for everyone. The figures are checked against GOV.UK every day.",
          zh: "谁都能免费用，数据每天和英国政府网站核对。只有英文。",
        }),
      ],
    },
    "design-system": {
      href: getLocalePath("/design-system", locale),
      name: t({ en: "Design System", zh: "设计系统" }),
      line: t({
        en: "What this page is built with.",
        zh: "这个网站，就是用它搭的。",
      }),
      details: [
        t({
          en: "Some fifty components, and the rules for colour, type and motion behind them. My other apps share them.",
          zh: "五十来个组件，加上背后的颜色、文字和动效规范。我的其他应用也都用它。",
        }),
        t({
          en: "Most components have a lab, where you change the settings and watch.",
          zh: "大多数组件都有实验台，可以一边调一边看。",
        }),
        t({
          en: "The docs are open to read, in English and Chinese.",
          zh: "文档公开，中英文都有。",
        }),
      ],
    },
    calculator: {
      href: getLocalePath("/calculator", locale),
      name: t({ en: "Calculator", zh: "计算器" }),
      line: t({ en: "Simple sums, done right.", zh: "加减乘除，都算得清楚。" }),
      details: [
        t({
          en: "It multiplies before it adds, and knows that 0.1 + 0.2 is 0.3, which computers often get wrong.",
          zh: "先乘除，后加减。它也知道 0.1 + 0.2 等于 0.3，很多程序会算错这一题。",
        }),
        t({
          en: "It works from the keyboard too.",
          zh: "用键盘也能算。",
        }),
      ],
    },
  };
  return PROJECT_MARKS.map((mark) => ({ ...mark, ...texts[mark.id] }));
}
