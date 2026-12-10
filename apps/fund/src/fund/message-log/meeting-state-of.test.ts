import { describe, expect, it } from "vitest";
import { meetingStateOf, type MeetingStateEntry } from "./meeting-state-of.ts";

const line = (
  agent: string,
  kind: string,
  toAgents: string[] = [],
): MeetingStateEntry => ({ agent, kind, toAgents });

describe("meetingStateOf", () => {
  it("holds a meeting from the PM's speech to the PM's next note, which drops the hands", () => {
    const meeting = [
      line("pm", "private_message", ["analyst-tech"]),
      line("pm", "said"),
      line("analyst-financials", "hand"),
      line("analyst-energy", "hand"),
      line("analyst-energy", "hand_down"),
      line("analyst-tech", "said"),
      line("risk", "note"),
      line("analyst-consumer", "hand"),
    ];
    expect(meetingStateOf(meeting, "pm")).toEqual({
      meeting: true,
      hands: ["analyst-financials", "analyst-consumer"],
    });
    const spoke = meetingStateOf(
      [...meeting, line("analyst-financials", "said")],
      "pm",
    );
    expect(spoke.hands).toEqual(["analyst-consumer"]);
    expect(
      meetingStateOf([...meeting, line("pm", "note")], "pm"),
    ).toMatchObject({
      meeting: false,
      hands: [],
    });
  });

  it("keeps the meeting going through the PM's notes when the message log says it began, until the log says it ended", () => {
    const meeting = [
      line("pm", "meeting_start"),
      line("pm", "said"),
      line("analyst-tech", "hand"),
      line("pm", "note"),
      line("pm", "said"),
      line("pm", "note"),
    ];
    expect(meetingStateOf(meeting, "pm")).toMatchObject({
      meeting: true,
      hands: ["analyst-tech"],
    });
    const ended = [...meeting, line("pm", "meeting_end"), line("pm", "note")];
    expect(meetingStateOf(ended, "pm")).toEqual({ meeting: false, hands: [] });
    expect(
      meetingStateOf(
        [...ended, line("pm", "meeting_start"), line("pm", "said")],
        "pm",
      ),
    ).toMatchObject({ meeting: true, hands: [] });
    expect(
      meetingStateOf([...meeting, line("server", "interrupted")], "pm"),
    ).toMatchObject({ meeting: false, hands: [] });
  });

  it("starts no meeting when someone other than the PM speaks", () => {
    expect(meetingStateOf([line("analyst-tech", "said")], "pm").meeting).toBe(
      false,
    );
  });

  it("ends the meeting when the session is interrupted, and a dismissed agent drops its hand", () => {
    const meeting = [line("pm", "said"), line("analyst-tech", "hand")];
    expect(
      meetingStateOf([...meeting, line("server", "interrupted")], "pm"),
    ).toMatchObject({ meeting: false, hands: [] });
    expect(
      meetingStateOf(
        [...meeting, line("pm", "dismissed", ["analyst-tech"])],
        "pm",
      ),
    ).toMatchObject({ meeting: true, hands: [] });
  });

  it("is over once the session is interrupted or closed, until it is resumed", () => {
    const over = (...kinds: string[]) =>
      meetingStateOf(
        kinds.map((kind) => line("server", kind)),
        "pm",
      ).over;
    expect(over("opened")).toBeUndefined();
    expect(over("opened", "interrupted", "unsolved")).toBe("interrupted");
    expect(over("opened", "interrupted", "resumed")).toBeUndefined();
    expect(over("opened", "interrupted", "resumed", "closed")).toBe("closed");
  });
});
