import type { TeamAgent } from "../roster.ts";
import { DISMISS_REASON, leaver } from "./scripted-team.ts";

type Tool = (name: string, input: Record<string, unknown>) => Promise<string>;

/** The scripted PM hires each analyst with its tool, and keeps each answer and the time it came. */
async function hire(
  tool: Tool,
  answers: Map<string, string>,
  agents: readonly TeamAgent[],
) {
  for (const agent of agents) {
    answers.set(`hiring-${agent.id}-at`, String(Date.now()));
    answers.set(
      `hire-${agent.id}`,
      await tool("hire_analyst", { name: agent.name, brief: agent.brief }),
    );
    answers.set(`hired-${agent.id}-at`, String(Date.now()));
  }
}

/** The scripted PM dismisses an analyst, then tries to reach it by private message, `speak` and reminder. */
async function dismissLeaver(
  tool: Tool,
  answers: Map<string, string>,
  reminderDue: string,
) {
  answers.set(
    "dismiss",
    await tool("dismiss_analyst", {
      analyst: leaver.id,
      reason: DISMISS_REASON,
    }),
  );
  answers.set("dismissed-at", String(Date.now()));
  answers.set(
    "gone-message",
    await tool("send_private_message", {
      to: [leaver.id],
      message: "[msg-pm-util] One more question.",
    }),
  );
  answers.set(
    "gone-speak",
    await tool("speak", {
      message: "[say-pm-util] Utilities, your view?",
      next: leaver.id,
    }),
  );
  answers.set(
    "gone-reminder",
    await tool("set_reminder", {
      agent: leaver.id,
      dueOn: reminderDue,
      body: "[scripted] a reminder for someone who has left",
    }),
  );
}

export const scriptedStaffing = { hire, dismissLeaver };
