import { CLAUDE_OPTIONS } from "@tuja/agent-harness/claude-options";
import { describeParts } from "@tuja/agent-harness/describe-parts";
import { groupTools } from "@tuja/agent-harness/group-tools";
import { harnessKeys } from "@tuja/agent-harness/harness-keys";
import type { AgentHarness, Label } from "@tuja/agent-harness/types";
import { z } from "zod";
import { TRIP_MODEL_ID } from "#src/ai/get-trip-model.ts";
import { assistantPrompt } from "#src/assistant/agent/assistant-prompt.ts";
import { readingPrompt } from "#src/assistant/agent/files/file-agent.ts";
import { HARNESS_IDS } from "#src/assistant/agent/harness-ids.ts";
import { LOAD_SKILL } from "#src/assistant/agent/load-skill.ts";
import { researchPrompt } from "#src/assistant/agent/research/research-agent.ts";
import {
  READING_AGENT,
  RESEARCH_AGENT,
  TRIP_AGENT_DEFAULTS,
} from "#src/assistant/agent/trip-agent-models.ts";
import type { TurnContext } from "#src/assistant/agent/turn-context.ts";
import { MEMORY, ownTools } from "#src/assistant/agent/turn-tools.ts";
import { conversationSummary } from "#src/assistant/http/conversation-summary.ts";
import {
  getTripSkills,
  type TripSkill,
} from "#src/assistant/skills/get-trip-skills.ts";
import type { TripsDb } from "#src/db/types.ts";

const { ownTool, givenTool, skill } = describeParts;

const APP: Label = { en: "Trip Planner", zh: "行程规划" };

const FROM_ANTHROPIC: Label = {
  en: "Comes from Anthropic, which writes its description.",
  zh: "Anthropic 提供的工具，说明由它提供。",
};

const NO_TURN: TurnContext = {
  get db(): TripsDb {
    throw new Error("There is no turn.");
  },
  userId: "",
  tripId: null,
  conversationId: "",
  turnId: "",
  emit: () => {},
  memberText: "",
  researcher: () => Promise.reject(new Error("There is no turn.")),
  files: new Map(),
  fileData: new Map(),
  fileReader: () => Promise.reject(new Error("There is no turn.")),
  signal: new AbortController().signal,
};

function assistantTools(skills: readonly TripSkill[]) {
  return [
    ...ownTools(NO_TURN, skills).map(({ name, description, inputSchema }) =>
      ownTool({
        name,
        description,
        input: z.toJSONSchema(inputSchema, {
          io: "input",
          unrepresentable: "any",
        }),
        ...(name === LOAD_SKILL && {
          fixed: {
            en: "It lists the names and descriptions of the skills, so edit those.",
            zh: "它由各个技能的名字和简介拼成，要改就去改技能。",
          },
        }),
      }),
    ),
    {
      ...givenTool(MEMORY, FROM_ANTHROPIC),
      enabledKey: harnessKeys.toolEnabled(MEMORY),
    },
  ];
}

const TOOL_GROUPS = [
  {
    id: "trip",
    name: { en: "The trip", zh: "行程" },
    tools: ["read_trip", "change_trip", "create_trip"],
  },
  {
    id: "places",
    name: { en: "Research", zh: "找地点" },
    tools: [RESEARCH_AGENT, "show_cards"],
  },
  {
    id: "files",
    name: { en: "Files", zh: "文件" },
    tools: ["read_file", READING_AGENT],
  },
  {
    id: "conversation",
    name: { en: "Conversation and memory", zh: "对话和记忆" },
    tools: ["ask_user", MEMORY, LOAD_SKILL],
  },
];

/** The trip planner's agents, as the Agents app shows them. */
export async function harnesses(): Promise<AgentHarness[]> {
  const skills = await getTripSkills();
  const { assistant, effort, research, reading } = TRIP_AGENT_DEFAULTS;
  return [
    {
      id: HARNESS_IDS.assistant,
      app: APP,
      name: { en: "Trip assistant", zh: "行程助手" },
      purpose: {
        en: "Talks with the members of a trip, and reads and changes its plan",
        zh: "和成员对话，查看并修改行程",
      },
      runs: {
        en: "When a member sends a message in a trip. An edit applies from the next message.",
        zh: "成员在行程里发消息时。改动从下一条消息起生效。",
      },
      model: {
        key: harnessKeys.model,
        value: assistant,
        options: CLAUDE_OPTIONS.models,
      },
      effort: {
        key: harnessKeys.effort,
        value: effort,
        options: CLAUDE_OPTIONS.efforts,
      },
      prompt: assistantPrompt.sections,
      tools: groupTools(assistantTools(skills), TOOL_GROUPS),
      skills: skills.map(skill),
      subagents: [
        {
          id: RESEARCH_AGENT,
          name: { en: "Place finder", zh: "找地点" },
          model: {
            key: harnessKeys.subagentModel(RESEARCH_AGENT),
            value: research,
            options: CLAUDE_OPTIONS.models,
          },
          prompt: researchPrompt,
          tools: ["web_search", "web_fetch"],
        },
        {
          id: READING_AGENT,
          name: { en: "File reader", zh: "读长文件" },
          model: {
            key: harnessKeys.subagentModel(READING_AGENT),
            value: reading,
            options: CLAUDE_OPTIONS.models,
          },
          prompt: readingPrompt,
          tools: ["read_file"],
        },
      ],
    },
    {
      id: HARNESS_IDS.summary,
      app: APP,
      name: { en: "Conversation summary", zh: "对话摘要" },
      purpose: {
        en: "Sums up a conversation for the next one to start with",
        zh: "总结一段对话，给下次对话用",
      },
      runs: { en: "When a conversation ends", zh: "对话结束时" },
      isHelper: true,
      model: {
        key: harnessKeys.model,
        value: TRIP_MODEL_ID,
        options: [TRIP_MODEL_ID],
      },
      prompt: conversationSummary.prompt,
      tools: [],
      skills: [],
      subagents: [],
    },
  ];
}
