import { describe, expect, it } from "vitest";
import { unsolvedBesidesInterruptedNote } from "./unsolved-at-end.ts";

const reason =
  "Claude Code returned an error result: Failed to authenticate. Run `claude auth login` to sign in again.";

describe("unsolvedBesidesInterruptedNote", () => {
  // 2026-12-07: the Desk showed the PM's failure twice: in the interruption note and in the list of agents that could not work.
  it("leaves out the PM when the interruption note gives the PM's reason, and keeps another agent with the same reason", () => {
    const note = `Work stopped because the portfolio manager could not work (${reason}).`;
    expect(
      unsolvedBesidesInterruptedNote(
        [
          { agentId: "pm", reason },
          { agentId: "analyst-1", reason },
        ],
        "pm",
        note,
      ),
    ).toEqual([{ agentId: "analyst-1", reason }]);
  });

  it("keeps the PM when the session was interrupted for another reason", () => {
    expect(
      unsolvedBesidesInterruptedNote(
        [{ agentId: "pm", reason }],
        "pm",
        "This session's work was interrupted (Error).",
      ),
    ).toEqual([{ agentId: "pm", reason }]);
  });
});
