import type { agentDefinition } from "@tuja/agent-harness/agent-definition";
import type { z } from "zod";

const MODELS = ["claude-haiku-5-5", "claude-sonnet-5-6", "claude-opus-5-6"];
const EFFORTS = ["low", "medium", "high"];
const APP = { en: "Corner Shop", zh: "街角小店" };

/** The app name of the key that would register the sample agents. */
export const SAMPLE_APP = APP.en;

/** Made-up agents for a fresh local database. Together they have each kind of part that the console shows. */
export const SAMPLE_AGENTS: Record<string, z.input<typeof agentDefinition>> = {
  "shop-support": {
    name: { en: "Support assistant", zh: "客服助手" },
    app: APP,
    purpose: {
      en: "Answers questions about orders and refunds",
      zh: "回答订单和退款的问题",
    },
    runs: {
      en: "When a customer sends a message",
      zh: "顾客发消息时",
    },
    model: { options: MODELS, default: "claude-haiku-5-5" },
    effort: { options: EFFORTS, default: "medium" },
    prompt: [
      {
        id: "role",
        title: { en: "Role", zh: "角色" },
        text: "You help the customers of Corner Shop, a small shop that sells tea, cups and books.\n\nAnswer in the language of the customer, in at most four sentences.",
      },
      {
        id: "refunds",
        title: { en: "Refunds", zh: "退款" },
        text: "A customer can send an order back within {{days}} days. Look the order up before you promise a refund.",
      },
      {
        id: "holiday",
        title: { en: "Holiday note", zh: "假期说明" },
        text: "The shop is closed for the holidays. Orders leave after {{reopens}}.",
        condition: {
          en: "Only while the shop is closed",
          zh: "只在小店休息时才有",
        },
      },
    ],
    tools: [
      {
        name: "find_order",
        description: "Finds an order by its number.",
        input: {
          type: "object",
          properties: {
            number: { type: "string", description: "Such as CS-1042." },
          },
          required: ["number"],
        },
      },
      {
        name: "refund_order",
        description: "Pays an order back to the card that paid it.",
        input: {
          type: "object",
          properties: {
            number: { type: "string" },
            reason: { type: "string" },
          },
          required: ["number", "reason"],
        },
      },
      {
        name: "web_search",
        about: {
          en: "Comes from the maker of the model, which writes its description.",
          zh: "模型厂商自带的工具，说明由它提供。",
        },
      },
    ],
    toolGroups: [
      {
        id: "orders",
        name: { en: "Orders", zh: "订单" },
        tools: ["find_order", "refund_order"],
      },
    ],
    skills: [
      {
        name: "gift-advice",
        description: "How to help a customer who looks for a present.",
        body: "Ask who the present is for and how much it can cost. Then suggest two things from the shop, and say why each one fits.",
      },
    ],
    subagents: [
      {
        id: "stock-checker",
        name: { en: "Stock checker", zh: "查库存" },
        description: "Checks whether the shop has something, and how many.",
        model: { options: MODELS, default: "claude-haiku-5-5" },
        prompt: [
          {
            id: "all",
            title: { en: "Prompt", zh: "提示词" },
            text: "You check the stock of Corner Shop. Answer with the name and the number of pieces, and nothing else.",
          },
        ],
        tools: ["find_order"],
      },
    ],
  },
  "shop-summary": {
    name: { en: "Conversation summary", zh: "对话摘要" },
    app: APP,
    purpose: {
      en: "Sums up a conversation for the shop owner",
      zh: "把一段对话总结给店主看",
    },
    runs: { en: "When a conversation ends", zh: "对话结束时" },
    isHelper: true,
    model: { options: ["claude-haiku-5-5"], default: "claude-haiku-5-5" },
    prompt: [
      {
        id: "all",
        title: { en: "Prompt", zh: "提示词" },
        text: "Sum up the conversation in two sentences: what the customer wanted, and how it ended.",
      },
    ],
  },
};
