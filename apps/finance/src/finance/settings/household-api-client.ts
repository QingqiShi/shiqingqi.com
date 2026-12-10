import { fetchJson } from "@tuja/auth-ui/fetch-json";
import type { InstructionChange } from "../ai/types.ts";

/**
 * Changes to the Household. Pull afterwards. Throws `ApiError` when the server
 * refuses a change, with status 403 when only the owner may make it and the
 * Member is not the owner.
 */
export const householdApiClient = {
  /** Renames the Household or changes its timezone. */
  async update(fields: { name?: string; timezone?: string }) {
    await fetchJson("/api/household", {
      method: "PATCH",
      body: JSON.stringify(fields),
    });
  },

  /** Saves the instructions the AI follows when it labels bank transactions. Any Member may. */
  async setAiInstructions(aiInstructions: string) {
    await fetchJson("/api/household/ai-instructions", {
      method: "PATCH",
      body: JSON.stringify({ aiInstructions }),
    });
  },

  /**
   * Adds one line to the AI instructions, or changes the line it replaces,
   * on the text as the server has it now. Throws `too-long` when the
   * instructions would grow past their limit.
   */
  async changeAiInstructions(change: InstructionChange) {
    await fetchJson("/api/household/ai-instructions", {
      method: "PATCH",
      body: JSON.stringify({ change }),
    });
  },

  /** Removes a Member and ends their access, or brings a removed Member back without it. */
  async setMemberRemoved(id: string, removed: boolean) {
    await fetchJson("/api/household/members", {
      method: "PATCH",
      body: JSON.stringify({ id, removed }),
    });
  },
};
