import { describe, expect, it } from "vitest";
import { cutOffMeeting, cutOffStarts } from "./cut-off-meeting.ts";

const line = (event: string, seat?: string, fields: object = {}) =>
  JSON.stringify({ t: "2026-11-27T14:00:00.000Z", seat, event, ...fields });

const open = line("day_open", undefined, { meeting: "m1", resumed: false });
const start = line("meeting_start", "pm");
const floorToTech = line("floor", "analyst-tech", { given: true });
const techSpeaks = line("entry", "analyst-tech", { position: 7, kind: "said" });

describe("cutOffMeeting", () => {
  it("names the colleague who had the floor when the run stopped before they spoke", () => {
    expect(cutOffMeeting([open, start, floorToTech], "m1")).toEqual({
      floor: "analyst-tech",
    });
  });

  it("names no one when the colleague had spoken or had let the floor pass, or when the stop itself ended the meeting", () => {
    expect(cutOffMeeting([open, start, floorToTech, techSpeaks], "m1")).toEqual(
      { floor: undefined },
    );
    expect(
      cutOffMeeting(
        [open, start, floorToTech, line("floor_unused", "analyst-tech")],
        "m1",
      ),
    ).toEqual({ floor: undefined });
    expect(
      cutOffMeeting(
        [open, start, line("meeting_end", "pm", { cut: true })],
        "m1",
      ),
    ).toEqual({ floor: undefined });
  });

  it("gives nothing for a meeting that ended, for a later run in which a turn of the chair ended well, and for another day's timeline", () => {
    const ended = [open, start, line("meeting_end", "pm", { cut: false })];
    expect(cutOffMeeting(ended, "m1")).toBeUndefined();
    const resumed = line("day_open", undefined, {
      meeting: "m1",
      resumed: true,
    });
    const chairTurn = (fields: object = {}) =>
      line("turn_end", "pm", { turn: 9, ...fields });
    expect(
      cutOffMeeting([open, start, floorToTech, resumed, chairTurn()], "m1"),
    ).toBeUndefined();
    // A run that stopped before the chair was told leaves it for the next.
    const cutAgain = [open, start, floorToTech, resumed];
    expect(cutOffMeeting(cutAgain, "m1")).toEqual({ floor: "analyst-tech" });
    expect(
      cutOffMeeting([...cutAgain, chairTurn({ failed: true }), resumed], "m1"),
    ).toEqual({ floor: "analyst-tech" });
    expect(cutOffMeeting([open, start], "m2")).toBeUndefined();
  });
});

describe("cutOffStarts", () => {
  const turnStart = (seat: string) => line("turn_start", seat, { turn: 1 });
  const turnEnd = (seat: string, fields: object = {}) =>
    line("turn_end", seat, { turn: 1, ...fields });

  it("names a seat whose turns all failed or never ended, and not one with a turn that ended well", () => {
    const lines = [
      open,
      turnStart("pm"),
      turnStart("risk"),
      turnEnd("risk"),
      turnStart("analyst-tech"),
      turnEnd("pm", { failed: true }),
      turnStart("analyst-energy"),
      turnEnd("analyst-energy", { failed: true }),
      turnStart("analyst-energy"),
      turnEnd("analyst-energy"),
    ];
    expect([...cutOffStarts(lines, "m1")].toSorted()).toEqual([
      "analyst-tech",
      "pm",
    ]);
    expect(cutOffStarts(lines, "m2").size).toBe(0);
  });
});
