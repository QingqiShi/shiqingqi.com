import { describe, expect, it } from "vitest";
import { roomOf, type RoomEntry } from "./room-of.ts";

const line = (
  seat: string,
  kind: string,
  toSeats: string[] = [],
): RoomEntry => ({ seat, kind, toSeats });

describe("roomOf", () => {
  it("holds a meeting from the PM's speech to the PM's next note, which drops the hands", () => {
    const meeting = [
      line("pm", "message", ["analyst-tech"]),
      line("pm", "said"),
      line("analyst-financials", "hand"),
      line("analyst-energy", "hand"),
      line("analyst-energy", "hand_down"),
      line("analyst-tech", "said"),
      line("risk", "note"),
      line("analyst-consumer", "hand"),
    ];
    expect(roomOf(meeting, "pm")).toEqual({
      meeting: true,
      hands: ["analyst-financials", "analyst-consumer"],
    });
    const spoke = roomOf(
      [...meeting, line("analyst-financials", "said")],
      "pm",
    );
    expect(spoke.hands).toEqual(["analyst-consumer"]);
    expect(roomOf([...meeting, line("pm", "note")], "pm")).toMatchObject({
      meeting: false,
      hands: [],
    });
  });

  it("holds a meeting that the record says has begun over the PM's notes until it says that it ended", () => {
    const meeting = [
      line("pm", "meeting_start"),
      line("pm", "said"),
      line("analyst-tech", "hand"),
      line("pm", "note"),
      line("pm", "said"),
      line("pm", "note"),
    ];
    expect(roomOf(meeting, "pm")).toMatchObject({
      meeting: true,
      hands: ["analyst-tech"],
    });
    const ended = [...meeting, line("pm", "meeting_end"), line("pm", "note")];
    expect(roomOf(ended, "pm")).toEqual({ meeting: false, hands: [] });
    expect(
      roomOf([...ended, line("pm", "meeting_start"), line("pm", "said")], "pm"),
    ).toMatchObject({ meeting: true, hands: [] });
    expect(
      roomOf([...meeting, line("platform", "interrupted")], "pm"),
    ).toMatchObject({ meeting: false, hands: [] });
  });

  it("starts no meeting when someone other than the PM speaks", () => {
    expect(roomOf([line("analyst-tech", "said")], "pm").meeting).toBe(false);
  });

  it("ends the meeting when the run is cut off, and a seat let go drops its hand", () => {
    const meeting = [line("pm", "said"), line("analyst-tech", "hand")];
    expect(
      roomOf([...meeting, line("platform", "interrupted")], "pm"),
    ).toMatchObject({ meeting: false, hands: [] });
    expect(
      roomOf([...meeting, line("pm", "dismissed", ["analyst-tech"])], "pm"),
    ).toMatchObject({ meeting: true, hands: [] });
  });

  it("is over once the session is cut off or closed, until it is carried on", () => {
    const over = (...kinds: string[]) =>
      roomOf(
        kinds.map((kind) => line("platform", kind)),
        "pm",
      ).over;
    expect(over("opened")).toBeUndefined();
    expect(over("opened", "interrupted", "unsolved")).toBe("interrupted");
    expect(over("opened", "interrupted", "resumed")).toBeUndefined();
    expect(over("opened", "interrupted", "resumed", "closed")).toBe("closed");
  });
});
