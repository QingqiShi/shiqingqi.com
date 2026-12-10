import { describe, expect, it } from "vitest";
import { interruptedMeeting } from "./interrupted-meeting.ts";

const line = (event: string, agent?: string, fields: object = {}) =>
  JSON.stringify({ t: "2026-11-27T14:00:00.000Z", agent, event, ...fields });

const open = line("day_open", undefined, { teamSession: "m1", resumed: false });
const start = line("meeting_start", "pm");
const callOnTech = line("called_on", "analyst-tech", { given: true });
const techSpeaks = line("entry", "analyst-tech", { position: 7, kind: "said" });

describe("interruptedMeeting", () => {
  it("names the colleague whom the PM called on when the runner process stopped before they spoke", () => {
    expect(interruptedMeeting([open, start, callOnTech], "m1")).toEqual({
      calledOn: "analyst-tech",
    });
  });

  it("names no one when the colleague had spoken or ended its turn without speaking, or when the stop itself ended the meeting", () => {
    expect(
      interruptedMeeting([open, start, callOnTech, techSpeaks], "m1"),
    ).toEqual({ calledOn: undefined });
    expect(
      interruptedMeeting(
        [open, start, callOnTech, line("called_on_unused", "analyst-tech")],
        "m1",
      ),
    ).toEqual({ calledOn: undefined });
    expect(
      interruptedMeeting(
        [open, start, line("meeting_end", "pm", { cut: true })],
        "m1",
      ),
    ).toEqual({ calledOn: undefined });
  });

  it("gives nothing for a meeting that ended, for a later runner process in which a turn of the PM ended without failure, and for another team session's runner events", () => {
    const ended = [open, start, line("meeting_end", "pm", { cut: false })];
    expect(interruptedMeeting(ended, "m1")).toBeUndefined();
    const resumed = line("day_open", undefined, {
      teamSession: "m1",
      resumed: true,
    });
    const pmTurn = (fields: object = {}) =>
      line("turn_end", "pm", { turn: 9, ...fields });
    expect(
      interruptedMeeting([open, start, callOnTech, resumed, pmTurn()], "m1"),
    ).toBeUndefined();
    // A runner process that stopped before the PM was told leaves it for the next.
    const cutAgain = [open, start, callOnTech, resumed];
    expect(interruptedMeeting(cutAgain, "m1")).toEqual({
      calledOn: "analyst-tech",
    });
    expect(
      interruptedMeeting(
        [...cutAgain, pmTurn({ failed: true }), resumed],
        "m1",
      ),
    ).toEqual({ calledOn: "analyst-tech" });
    expect(interruptedMeeting([open, start], "m2")).toBeUndefined();
  });
});
