import { CLAUDE_OPTIONS } from "@tuja/agent-harness/claude-options";
import { defaultValues } from "@tuja/agent-harness/default-values";
import { describeParts } from "@tuja/agent-harness/describe-parts";
import { groupTools } from "@tuja/agent-harness/group-tools";
import { harnessKeys } from "@tuja/agent-harness/harness-keys";
import type { AgentHarness, Label } from "@tuja/agent-harness/types";
import { z } from "zod";
import { TRIP_MODEL_ID } from "#src/ai/get-trip-model.ts";
import { assistantPrompt } from "#src/assistant/agent/assistant-prompt.ts";
import { readingPrompt } from "#src/assistant/agent/files/file-agent.ts";
import { HARNESS_IDS } from "#src/assistant/agent/harness-ids.ts";
import { LOAD_SKILL, TRIP_SKILLS } from "#src/assistant/agent/load-skill.ts";
import { researchPrompt } from "#src/assistant/agent/research/research-agent.ts";
import {
  READING_AGENT,
  RESEARCH_AGENT,
} from "#src/assistant/agent/trip-agent-models.ts";
import type { TurnContext } from "#src/assistant/agent/turn-context.ts";
import { MEMORY, ownTools } from "#src/assistant/agent/turn-tools.ts";
import { conversationSummary } from "#src/assistant/http/conversation-summary.ts";
import type { TripsDb } from "#src/db/types.ts";

const { ownTool, givenTool, skill } = describeParts;

const APP: Label = { en: "Trip Planner", zh: "行程规划" };

const FROM_ANTHROPIC: Label = {
  en: "Comes from Anthropic, which writes its description.",
  zh: "Anthropic 提供的工具，说明由它提供。",
};

/** Only the names and the inputs of the tools are read from a turn that does not exist. */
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
  values: defaultValues(HARNESS_IDS.assistant),
  signal: new AbortController().signal,
};

function assistantTools() {
  return [
    ...ownTools(NO_TURN).map(({ name, inputSchema }) =>
      ownTool(
        name,
        z.toJSONSchema(inputSchema, { io: "input", unrepresentable: "any" }),
      ),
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
export function harnesses(): AgentHarness[] {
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
        options: CLAUDE_OPTIONS.models,
      },
      effort: {
        key: harnessKeys.effort,
        options: CLAUDE_OPTIONS.efforts,
      },
      prompt: assistantPrompt.sections,
      tools: groupTools(assistantTools(), TOOL_GROUPS),
      skills: TRIP_SKILLS.map(skill),
      subagents: [
        {
          id: RESEARCH_AGENT,
          name: { en: "Place finder", zh: "找地点" },
          model: {
            key: harnessKeys.subagentModel(RESEARCH_AGENT),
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
        options: [TRIP_MODEL_ID],
      },
      prompt: conversationSummary.prompt,
      tools: [],
      skills: [],
      subagents: [],
    },
  ];
}
