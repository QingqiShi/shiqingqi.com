import type { TeamSeat } from "../roster.ts";
import { DISMISS_REASON, leaver } from "./canned-team.ts";

type Tool = (name: string, input: Record<string, unknown>) => Promise<string>;

/** The canned chair hires the analysts through its tool, and keeps each answer and when it came. */
async function hire(
  tool: Tool,
  answers: Map<string, string>,
  seats: readonly TeamSeat[],
) {
  for (const seat of seats) {
    answers.set(`hiring-${seat.id}-at`, String(Date.now()));
    answers.set(
      `hire-${seat.id}`,
      await tool("hire_analyst", { name: seat.name, brief: seat.brief }),
    );
    answers.set(`hired-${seat.id}-at`, String(Date.now()));
  }
}

/** The canned chair lets an analyst go, then tries to reach it by every route. */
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
    await tool("send_message", {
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
      seat: leaver.id,
      dueOn: reminderDue,
      body: "[canned] a reminder for someone who has left",
    }),
  );
}

export const cannedStaffing = { hire, dismissLeaver };
