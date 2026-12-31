import { CLAUDE_OPTIONS } from "@tuja/agent-harness/claude-options";
import { defaultValues } from "@tuja/agent-harness/default-values";
import { describeParts } from "@tuja/agent-harness/describe-parts";
import { groupTools } from "@tuja/agent-harness/group-tools";
import { harnessKeys } from "@tuja/agent-harness/harness-keys";
import type {
  AgentHarness,
  HarnessSubagent,
  Label,
} from "@tuja/agent-harness/types";
import { z } from "zod";
import { HARNESS_IDS } from "#src/fund/runner/harness-ids.ts";
import { BROWSER_TOOL_NAMES } from "#src/team/browser-server.ts";
import { LogsFolder } from "#src/team/logs-folder.ts";
import { AGENT_MODELS } from "#src/team/model-preset.ts";
import { pmAgent } from "#src/team/roster.ts";
import { ServerClient } from "#src/team/server-client.ts";
import { SUBAGENT_IDS } from "#src/team/subagents.ts";
import { PROMPT_SECTIONS } from "#src/team/system-prompt.ts";
import { teamFolders } from "#src/team/team-folders.ts";
import { TEAM_SKILLS } from "#src/team/team-skills.ts";
import { workTools } from "#src/team/work-tools.ts";
import { zodShape } from "#src/team/zod-shape.ts";
import { mapTranslationPrompt } from "#src/translation/translate-map-texts.ts";
import {
  TRANSLATION_MODEL_ID,
  translationPrompt,
} from "#src/translation/translate-team-texts.ts";

const { ownTool, givenTool, skill } = describeParts;

const APP: Label = { en: "Paper Fund", zh: "模拟基金" };

const SUBAGENT_NAMES: Record<(typeof SUBAGENT_IDS)[number], Label> = {
  researcher: { en: "Researcher", zh: "研究员" },
  "bear-case": { en: "Bear case", zh: "反方" },
};

/** The portfolio manager's tools, on folders and a server that do not exist: only their names and inputs are read. */
function managerTools() {
  const pm = pmAgent();
  const folders = teamFolders({ FUND_TEAM_DIR: "/fund-team" });
  const server = new ServerClient("http://server.invalid", "");
  return workTools(pm, {
    folders,
    server,
    files: {
      beforeCommand: (_agentId, command) => ({ start: 0, command }),
      afterCommand: () => Promise.resolve(),
      afterTurn: () => Promise.resolve(),
    },
    research: {
      getBytes: () => Promise.reject(new Error("There is no runner.")),
      sec: null,
      secDownload: null,
    },
    logs: new LogsFolder(
      server,
      folders,
      pm.id,
      (id) => id,
      () => {},
    ),
    values: defaultValues(HARNESS_IDS.portfolioManager),
    log: () => {},
  }).map(({ name, inputSchema }) =>
    ownTool(
      name,
      z.toJSONSchema(z.object(zodShape(inputSchema)), {
        io: "input",
        unrepresentable: "any",
      }),
    ),
  );
}

const FROM_SDK: Label = {
  en: "Built into the Claude Agent SDK, which writes its description.",
  zh: "Claude Agent SDK 自带的工具，说明由它提供。",
};

const GIVEN_TOOLS = [
  givenTool("WebSearch", FROM_SDK),
  givenTool("WebFetch", FROM_SDK),
  givenTool("browser", {
    en: `The Playwright browser, with ${String(BROWSER_TOOL_NAMES.size)} actions. Playwright writes their descriptions.`,
    zh: `Playwright 浏览器，共 ${String(BROWSER_TOOL_NAMES.size)} 个操作，说明由 Playwright 提供。`,
  }),
  givenTool("Agent", FROM_SDK),
  givenTool("SendMessage", FROM_SDK),
  givenTool("Skill", FROM_SDK),
];

const TOOL_GROUPS = [
  {
    id: "judgements",
    name: { en: "Judgements", zh: "判断" },
    tools: [
      "get_cases",
      "write_own_case",
      "write_watch_case",
      "write_pass_case",
      "score_case",
      "get_views",
      "write_view",
      "score_view",
      "get_questions",
      "open_question",
      "update_question",
      "close_question",
      "get_cash_views",
      "write_cash_view",
      "score_cash_view",
      "get_scoreboard",
    ],
  },
  {
    id: "research",
    name: { en: "Research", zh: "研究" },
    tools: [
      "get_data",
      "get_screen",
      "write_screen",
      "bash",
      "WebSearch",
      "WebFetch",
      "browser",
    ],
  },
  {
    id: "trading",
    name: { en: "Trading", zh: "交易" },
    tools: [
      "get_status",
      "get_orders",
      "place_order",
      "cancel_order",
      "get_trade_log",
    ],
  },
  {
    id: "investor",
    name: { en: "For the investor", zh: "给投资人" },
    tools: ["write_summary", "edit_text", "look_at_page", "get_investor_notes"],
  },
  {
    id: "reminders",
    name: { en: "Reminders", zh: "提醒" },
    tools: ["get_reminders", "set_reminder", "cancel_reminder"],
  },
  {
    id: "sessions",
    name: { en: "Extra sessions", zh: "额外开工" },
    tools: ["plan_session", "cancel_planned_session"],
  },
  {
    id: "subagents-and-skills",
    name: { en: "Sub-agents and skills", zh: "子智能体和技能" },
    tools: ["Agent", "SendMessage", "Skill"],
  },
];

const SUBAGENTS: HarnessSubagent[] = SUBAGENT_IDS.map((id) => ({
  id,
  name: SUBAGENT_NAMES[id],
  model: { key: harnessKeys.subagentModel(id), options: AGENT_MODELS },
  effort: {
    key: harnessKeys.subagentEffort(id),
    options: CLAUDE_OPTIONS.efforts,
  },
  description: { key: harnessKeys.subagentDescription(id) },
  prompt: [
    {
      key: harnessKeys.subagentPrompt(id, "all"),
      title: { en: "Prompt", zh: "提示词" },
    },
  ],
  tools: ["WebSearch", "WebFetch", "bash", "get_data", "browser"],
}));

/** The fund's agents, as the Agents app shows them. */
export function harnesses(): AgentHarness[] {
  return [
    {
      id: HARNESS_IDS.portfolioManager,
      app: APP,
      name: { en: "Portfolio manager", zh: "基金经理" },
      purpose: {
        en: "Runs the fund: keeps its judgements, researches stocks and places orders",
        zh: "独自管理基金：维护判断、研究股票、下单",
      },
      runs: {
        en: "Every weekday, at the times that it plans itself, and when you start it on the Manager page. An edit applies from its next start.",
        zh: "每个工作日自动开工一次，它也会自己安排额外开工，你还可以在「经理」页手动开工。改动从下次开工起生效。",
      },
      model: { key: harnessKeys.model, options: AGENT_MODELS },
      effort: {
        key: harnessKeys.effort,
        options: CLAUDE_OPTIONS.efforts,
      },
      prompt: PROMPT_SECTIONS,
      tools: groupTools([...managerTools(), ...GIVEN_TOOLS], TOOL_GROUPS),
      skills: TEAM_SKILLS.map(skill),
      subagents: SUBAGENTS,
    },
    {
      id: HARNESS_IDS.translator,
      app: APP,
      name: { en: "Translator", zh: "翻译" },
      purpose: {
        en: "Translates what the portfolio manager writes into Chinese",
        zh: "把经理写的英文译成中文给你看",
      },
      runs: {
        en: "When you open a page in Chinese. A text that is already translated keeps its translation after an edit.",
        zh: "打开中文页面时。已经译好的文字不会因为改动而重译。",
      },
      isHelper: true,
      model: {
        key: harnessKeys.model,
        options: [TRANSLATION_MODEL_ID],
      },
      prompt: [...translationPrompt, ...mapTranslationPrompt],
      tools: [],
      skills: [],
      subagents: [],
    },
  ];
}
