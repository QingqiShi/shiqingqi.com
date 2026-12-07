import { describe, expect, it } from "vitest";
import { unsolvedBesidesCutOffNote } from "./unsolved-at-end.ts";

const reason =
  "Claude Code returned an error result: Failed to authenticate. Run `claude auth login` to sign in again.";

describe("unsolvedBesidesCutOffNote", () => {
  // 2026-12-07: the Desk told the PM's failure in the cut-off note and again in the list of seats that could not work.
  it("leaves out the PM when the cut-off note gives its reason, and keeps a seat with the same reason", () => {
    const note = `Work stopped because the portfolio manager could not work (${reason}).`;
    expect(
      unsolvedBesidesCutOffNote(
        [
          { seatId: "pm", reason },
          { seatId: "analyst-1", reason },
        ],
        "pm",
        note,
      ),
    ).toEqual([{ seatId: "analyst-1", reason }]);
  });

  it("keeps the PM when the session was cut off for another reason", () => {
    expect(
      unsolvedBesidesCutOffNote(
        [{ seatId: "pm", reason }],
        "pm",
        "This session's work was interrupted (Error).",
      ),
    ).toEqual([{ seatId: "pm", reason }]);
  });
});
