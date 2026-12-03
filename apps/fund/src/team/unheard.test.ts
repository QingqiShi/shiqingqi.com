import { describe, expect, it } from "vitest";
import { meetingRecord } from "./records.ts";
import {
  addressLine,
  hears,
  unheard,
  unheardBlock,
  type RecordLine,
} from "./unheard.ts";

const NAMES: Record<string, string> = {
  pm: "Portfolio Manager",
  tech: "Technology Analyst",
  health: "Health Care Analyst",
};
const nameOf = (id: string) => NAMES[id] ?? id;
const ROSTER = [{ id: "pm" }, { id: "tech" }, { id: "health" }];

function line(
  position: number,
  seat: string,
  kind: string,
  toSeats: string[] = [],
  toEveryone = false,
): RecordLine {
  return {
    position,
    seat,
    kind,
    toSeats,
    toEveryone,
    body: `entry ${String(position)}`,
  };
}

/** A day: the open, the chair's messages, a reply and notes, then a meeting with a raised hand. */
const day = [
  line(1, "platform", "opened"),
  line(2, "pm", "message", ["tech"]),
  line(3, "pm", "message", ["health"]),
  line(4, "pm", "note"),
  line(5, "tech", "message", ["pm"]),
  line(6, "tech", "note"),
  line(7, "pm", "said", ["tech", "health"], true),
  line(8, "health", "hand", ["pm"]),
  line(9, "tech", "said", ["pm", "health"], true),
];

describe("who hears what", () => {
  it("lets a message or a report reach only its addressees, speech everyone else, and nothing else anyone (a note of an older record included)", () => {
    const hearers = (entry: RecordLine) =>
      ROSTER.filter((seat) => hears(entry, seat.id)).map((s) => s.id);
    expect(hearers(line(1, "pm", "message", ["tech"]))).toEqual(["tech"]);
    expect(hearers(line(1, "tech", "report", ["pm"]))).toEqual(["pm"]);
    expect(hearers(line(1, "pm", "note"))).toEqual([]);
    expect(hearers(line(1, "tech", "note"))).toEqual([]);
    expect(hearers(line(1, "tech", "hand"))).toEqual([]);
    expect(hearers(line(1, "tech", "hand_down"))).toEqual([]);
    for (const kind of ["said", "statement", "reply"]) {
      expect(hearers(line(1, "tech", kind))).toEqual(["pm", "health"]);
    }
    expect(hearers(line(1, "platform", "opened"))).toEqual([]);
    expect(hearers(line(1, "tech", "something else"))).toEqual([]);
  });

  it("puts in a seat's message only the messages to it and the speech", () => {
    const of = (seat: string) =>
      unheard(day, new Set(), seat).map((entry) => entry.position);
    expect(of("health")).toEqual([3, 7, 9]);
    expect(of("pm")).toEqual([5, 9]);
    expect(unheard(day, new Set([5]), "pm").map((e) => e.position)).toEqual([
      9,
    ]);
  });

  it("keeps messages, notes and hands out of the record file that every seat reads", () => {
    const file = meetingRecord(
      {
        meeting: {
          id: "m",
          key: "2026-11-27",
          date: "2026-11-27",
          status: "open",
          minutes: null,
        },
        entries: day.map((entry) => ({
          ...entry,
          toSeats: [...entry.toSeats],
        })),
      },
      nameOf,
    );
    for (const entry of day) {
      expect(file.includes(`\n${entry.body}\n`)).toBe(
        [1, 7, 9].includes(entry.position),
      );
    }
  });
});

describe("messages", () => {
  it("come under their own line before the speech, each with its sender and addressees", () => {
    const block =
      unheardBlock(
        [line(2, "pm", "message", ["health", "tech"]), day[6]],
        "health",
        nameOf,
      ) ?? "";
    expect(block).toBe(
      "Messages for you:\n\nPortfolio Manager (to you and the Technology Analyst): entry 2\n\nSaid at the meeting:\n\nPortfolio Manager (to everyone): entry 7",
    );
    expect(unheardBlock([], "health", nameOf)).toBeUndefined();
  });
});

describe("the address line", () => {
  it("tells an addressee whom else the speaker spoke to", () => {
    const speaker = "Portfolio Manager";
    expect(
      addressLine(
        speaker,
        { toSeats: ["pm"], toEveryone: false },
        "pm",
        nameOf,
      ),
    ).toBe("Portfolio Manager (to you):");
    expect(
      addressLine(
        speaker,
        { toSeats: ["tech", "health"], toEveryone: false },
        "health",
        nameOf,
      ),
    ).toBe("Portfolio Manager (to you and the Technology Analyst):");
    expect(
      addressLine(
        speaker,
        { toSeats: ["tech"], toEveryone: true },
        "tech",
        nameOf,
      ),
    ).toBe("Portfolio Manager (to everyone):");
  });
});
