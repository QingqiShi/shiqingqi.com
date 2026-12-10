import { describe, expect, it } from "vitest";
import { messageLogFile } from "./logs-folder.ts";
import {
  addressLine,
  hears,
  undelivered,
  undeliveredBlock,
  type MessageLogLine,
} from "./undelivered.ts";

const NAMES: Record<string, string> = {
  pm: "Portfolio Manager",
  tech: "Technology Analyst",
  health: "Health Care Analyst",
};
const nameOf = (id: string) => NAMES[id] ?? id;
const ROSTER = [{ id: "pm" }, { id: "tech" }, { id: "health" }];

function line(
  position: number,
  agent: string,
  kind: string,
  toAgents: string[] = [],
  toEveryone = false,
): MessageLogLine {
  return {
    position,
    agent,
    kind,
    toAgents,
    toEveryone,
    body: `entry ${String(position)}`,
  };
}

/** A day: the open, the PM's private messages, a reply and notes, then a meeting with a raised hand. */
const day = [
  line(1, "server", "opened"),
  line(2, "pm", "private_message", ["tech"]),
  line(3, "pm", "private_message", ["health"]),
  line(4, "pm", "note"),
  line(5, "tech", "private_message", ["pm"]),
  line(6, "tech", "note"),
  line(7, "pm", "said", ["tech", "health"], true),
  line(8, "health", "hand", ["pm"]),
  line(9, "tech", "said", ["pm", "health"], true),
];

describe("who hears what", () => {
  it("delivers a private message or a report only to its addressees and speech to everyone else, and delivers nothing else to anyone (a note of an older message log included)", () => {
    const hearers = (entry: MessageLogLine) =>
      ROSTER.filter((agent) => hears(entry, agent.id)).map((s) => s.id);
    expect(hearers(line(1, "pm", "private_message", ["tech"]))).toEqual([
      "tech",
    ]);
    expect(hearers(line(1, "tech", "report", ["pm"]))).toEqual(["pm"]);
    expect(hearers(line(1, "pm", "note"))).toEqual([]);
    expect(hearers(line(1, "tech", "note"))).toEqual([]);
    expect(hearers(line(1, "tech", "hand"))).toEqual([]);
    expect(hearers(line(1, "tech", "hand_down"))).toEqual([]);
    for (const kind of ["said", "statement", "reply"]) {
      expect(hearers(line(1, "tech", kind))).toEqual(["pm", "health"]);
    }
    expect(hearers(line(1, "server", "opened"))).toEqual([]);
    expect(hearers(line(1, "tech", "something else"))).toEqual([]);
  });

  it("puts in an agent's message only the private messages to it and the speech", () => {
    const of = (agent: string) =>
      undelivered(day, new Set(), agent).map((entry) => entry.position);
    expect(of("health")).toEqual([3, 7, 9]);
    expect(of("pm")).toEqual([5, 9]);
    expect(undelivered(day, new Set([5]), "pm").map((e) => e.position)).toEqual(
      [9],
    );
  });

  it("keeps private messages, notes and hands out of the message log file that every agent reads", () => {
    const file = messageLogFile(
      {
        teamSession: {
          id: "m",
          key: "2026-11-27",
          date: "2026-11-27",
          status: "open",
          minutes: null,
        },
        entries: day.map((entry) => ({
          ...entry,
          toAgents: [...entry.toAgents],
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

describe("private messages", () => {
  it("come under their own line before the speech, each with its sender and addressees", () => {
    const block =
      undeliveredBlock(
        [line(2, "pm", "private_message", ["health", "tech"]), day[6]],
        "health",
        nameOf,
      ) ?? "";
    expect(block).toBe(
      "Messages for you:\n\nPortfolio Manager (to you and the Technology Analyst): entry 2\n\nSaid at the meeting:\n\nPortfolio Manager (to everyone): entry 7",
    );
    expect(undeliveredBlock([], "health", nameOf)).toBeUndefined();
  });
});

describe("the address line", () => {
  it("tells an addressee whom else the speaker spoke to", () => {
    const speaker = "Portfolio Manager";
    expect(
      addressLine(
        speaker,
        { toAgents: ["pm"], toEveryone: false },
        "pm",
        nameOf,
      ),
    ).toBe("Portfolio Manager (to you):");
    expect(
      addressLine(
        speaker,
        { toAgents: ["tech", "health"], toEveryone: false },
        "health",
        nameOf,
      ),
    ).toBe("Portfolio Manager (to you and the Technology Analyst):");
    expect(
      addressLine(
        speaker,
        { toAgents: ["tech"], toEveryone: true },
        "tech",
        nameOf,
      ),
    ).toBe("Portfolio Manager (to everyone):");
  });
});
