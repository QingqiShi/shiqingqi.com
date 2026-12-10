import { describe, expect, it } from "vitest";
import { interruptedMeeting } from "./interrupted-meeting.ts";
import {
  cannotEnd,
  PM_NO_PRIVATE_MESSAGES,
  couldNotSpeak,
  didNotSpeak,
  END_ALONE,
  CALLED_ON_LINE,
  handsLine,
  everyoneHeardLine,
  MEETING_ENDED,
  MEETING_RULES,
  NO_PRIVATE_MESSAGES,
  NOT_CALLED_ON,
  notSpokenYet,
} from "./meeting-rules.ts";
import { runnerEventLines } from "./runner-events.ts";
import { DATE, TEAM_SESSION } from "./testing/fake-server.ts";
import {
  folders,
  freshTeamEachTest,
  health,
  inMessageLog,
  openTeam,
  server,
  pm,
  promptsOf,
  risk,
  tech,
  until,
} from "./testing/open-team.ts";
import { agentUnavailableLine } from "./unavailable-agents.ts";
import { reportLine, UNDELIVERED_HEADING } from "./undelivered.ts";
import { AgentSessionFailure } from "./with-retries.ts";

freshTeamEachTest();

const kindsOf = (agentId: string) =>
  server.entries
    .filter(({ agent }) => agent === agentId)
    .map(({ kind }) => kind);

const times = (text: string, part: string) => text.split(part).length - 1;

const turnsEnded = (agentId: string) =>
  runnerEventLines(folders, DATE).filter(
    (line) =>
      line.includes('"event":"turn_end"') &&
      line.includes(`"agent":"${agentId}"`),
  ).length;

const meetingEvents = () =>
  runnerEventLines(folders, DATE).flatMap(
    (line) => /"event":"(meeting_\w+)"/.exec(line)?.[1] ?? [],
  );

const unavailable = () =>
  Promise.reject(new AgentSessionFailure("no answer", undefined));

describe("the answer of a tool", () => {
  it("leaves out what colleagues sent or said while the agent worked, which is delivered at the start of its next turn", async () => {
    const answers: string[] = [];
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("send_private_message", { to: [tech.id], message: "[go]" });
          await until(() => promptsOf(tech.id).length === 1);
          await use("send_private_message", {
            to: [tech.id],
            message: "[go-2]",
          });
          await until(() => inMessageLog("[t-report-2]"));
          answers.push(await use("get_orders"));
          return "";
        }
        if (call.prompt.includes("[t-report-2]")) {
          await use("speak", { message: "[p1]" });
          await until(() => promptsOf(tech.id).length === 3);
          await use("speak", { message: "[p2]" });
        }
        return "";
      },
      [tech.id]: async (call, use) => {
        if (call.prompt.includes("[go]")) {
          await until(() => inMessageLog("[go-2]"));
          answers.push(await use("get_orders"));
          return "[t-report]";
        }
        if (call.prompt.includes("[go-2]")) return "[t-report-2]";
        if (call.prompt.includes("[p1]")) {
          await until(() => inMessageLog("[p2]"));
          answers.push(await use("raise_hand"), await use("get_orders"));
        }
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(answers).toEqual([
      "orders: (none)",
      "orders: (none)",
      "Raised.",
      "orders: (none)",
    ]);
    const techPrompts = promptsOf(tech.id);
    expect(techPrompts[1]).toContain("[go-2]");
    expect(techPrompts[3]).toContain("[p2]");
    expect(promptsOf(pm.id)[1]).toContain(reportLine(tech.name, "[t-report]"));
    expect(promptsOf(pm.id)[1]).toContain(
      reportLine(tech.name, "[t-report-2]"),
    );
  });
});

describe("private messages while a meeting is on", () => {
  it("are denied to an analyst and to the portfolio manager, including in the step that begins the meeting, and reach no one", async () => {
    const denials: string[] = [];
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (!call.prompt.includes("[opening]")) return "";
        const [, sent] = await Promise.all([
          use("speak", { message: "[p1]" }),
          use("send_private_message", {
            to: [tech.id],
            message: "[pm-private]",
          }),
        ]);
        denials.push(sent);
        return "";
      },
      [tech.id]: async (call, use) => {
        if (!call.prompt.includes("[p1]")) return "";
        denials.push(
          await use("send_private_message", {
            to: [pm.id, health.id],
            message: "[t-private]",
          }),
        );
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(denials.toSorted()).toEqual(
      [PM_NO_PRIVATE_MESSAGES, NO_PRIVATE_MESSAGES].toSorted(),
    );
    expect(server.entries.map(({ kind }) => kind)).not.toContain(
      "private_message",
    );
  });
});

describe("a call from the portfolio manager", () => {
  it("reaches only the colleague called on last: a colleague called on earlier cannot speak, and its raised hand stays up", async () => {
    let denied = "";
    let takenOver = false;
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("speak", { message: "[p1]", next: tech.id });
          await until(() => promptsOf(tech.id).length === 1);
          await use("speak", { message: "[p2]", next: health.id });
          takenOver = true;
          await until(() => denied !== "");
        }
        return "";
      },
      [tech.id]: async (call, use) => {
        if (!call.prompt.includes(CALLED_ON_LINE)) return "";
        await use("raise_hand");
        await until(() => takenOver);
        denied = await use("speak", { message: "[t1]" });
        return "";
      },
      [health.id]: async (call, use) => {
        if (call.prompt.includes(CALLED_ON_LINE)) {
          await use("speak", { message: "[h1]" });
        }
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(denied).toBe(NOT_CALLED_ON);
    expect(inMessageLog("[h1]")).toBe(true);
    const heard = promptsOf(pm.id)[1];
    expect(heard).toContain("[h1]");
    expect(heard).toContain(handsLine([tech.name]));
    expect(promptsOf(pm.id).join("\n")).not.toContain(didNotSpeak(tech));
  });

  it("comes back to the portfolio manager with a line that starts its turn when the colleague called on does not speak or is unavailable", async () => {
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("speak", { message: "[p1]", next: tech.id });
        } else if (call.prompt.includes(didNotSpeak(tech))) {
          await use("speak", { message: "[p2]", next: health.id });
        }
        return "";
      },
      [health.id]: (call) =>
        call.prompt.includes(CALLED_ON_LINE)
          ? unavailable()
          : Promise.resolve(""),
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(promptsOf(pm.id)[1]).toBe(didNotSpeak(tech));
    expect(promptsOf(pm.id)[2]).toBe(
      [
        couldNotSpeak(health),
        agentUnavailableLine(health, "no answer", 3),
      ].join("\n\n"),
    );
  });

  it("lets the colleague speak only once the call has been delivered, and a colleague called on twice can still speak", async () => {
    const answers: string[] = [];
    let calledOn = false;
    let delivered = false;
    let again = false;
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (!call.prompt.includes("[opening]")) return "";
        await use("speak", { message: "[p1]" });
        await until(() => promptsOf(tech.id).length === 1);
        await use("speak", { message: "[p2]", next: tech.id });
        calledOn = true;
        await until(() => delivered);
        await use("speak", { message: "[p3]", next: tech.id });
        again = true;
        return "";
      },
      [tech.id]: async (call, use) => {
        if (promptsOf(tech.id).length === 1) {
          await until(() => calledOn);
          answers.push(await use("speak", { message: "[t-early]" }));
        } else if (call.prompt.includes(CALLED_ON_LINE)) {
          delivered = true;
          await until(() => again);
          answers.push(await use("speak", { message: "[t1]" }));
        }
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(answers).toEqual([NOT_CALLED_ON, "Said."]);
    expect(promptsOf(tech.id).join("").split(CALLED_ON_LINE)).toHaveLength(2);
  });

  it("tells the portfolio manager, when a hand starts its turn, which colleague called on has not spoken yet", async () => {
    let told: string | undefined;
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("speak", { message: "[p1]", next: tech.id });
        } else if (call.prompt.includes(handsLine([health.name]))) {
          told ??= call.prompt;
        }
        return "";
      },
      [tech.id]: async (call, use) => {
        if (!call.prompt.includes(CALLED_ON_LINE)) return "";
        await until(() => told !== undefined);
        await use("speak", { message: "[t1]" });
        return "";
      },
      [health.id]: async (call, use) => {
        if (call.prompt.includes("[p1]")) await use("raise_hand");
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(told).toContain(notSpokenYet(tech.name));
    expect(inMessageLog("[t1]")).toBe(true);
  });
});

describe("the portfolio manager at its meeting", () => {
  it("is told once everyone has heard, including of a hand that it was told of earlier and did not call on", async () => {
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("speak", { message: "[p1]" });
          return "[pm-1]";
        }
        if (call.prompt === handsLine([health.name])) return "[pm-told]";
        await use("speak", { end: true });
        return "[pm-3]";
      },
      [health.id]: async (call, use) => {
        if (call.prompt.includes("[p1]")) await use("raise_hand");
        return "";
      },
      [tech.id]: async (call) => {
        if (call.prompt.includes("[p1]")) {
          await until(() => inMessageLog("[pm-told]"));
        }
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(promptsOf(pm.id).slice(1)).toEqual([
      handsLine([health.name]),
      everyoneHeardLine([health.name]),
    ]);
    expect(kindsOf(pm.id)).toEqual([
      "meeting_start",
      "said",
      "note",
      "note",
      "meeting_end",
      "note",
    ]);
    expect(
      interruptedMeeting(runnerEventLines(folders, DATE), TEAM_SESSION),
    ).toBe(undefined);
  });

  it("cannot end the meeting while a colleague is listening or looking something up, or while a hand is up that it was not told of; after that it can end the meeting, send out work and hold a second meeting in the same turn", async () => {
    const answers: string[] = [];
    let looking = false;
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          const [, listening, together] = await Promise.all([
            use("speak", { message: "[p1]" }),
            use("speak", { end: true }),
            use("speak", { message: "[p-last]", end: true }),
          ]);
          answers.push(listening, together);
          await until(
            () =>
              looking && turnsEnded(risk.id) > 0 && turnsEnded(health.id) > 0,
          );
          answers.push(await use("speak", { end: true }));
          looking = false;
          await until(() => turnsEnded(tech.id) > 0);
          answers.push(await use("speak", { end: true }));
          return "";
        }
        if (call.prompt !== handsLine([health.name])) return "";
        answers.push(await use("speak", { end: true }));
        answers.push(
          await use("send_private_message", {
            to: [tech.id],
            message: "[work]",
          }),
        );
        await until(() => inMessageLog("[t-report]"));
        answers.push(await use("speak", { message: "[p-early]" }));
        return "";
      },
      [tech.id]: async (call, use) => {
        if (call.prompt.includes("[work]")) return "[t-report]";
        if (!call.prompt.includes("[p1]")) return "";
        await use("get_orders");
        looking = true;
        await until(() => !looking);
        return "";
      },
      [health.id]: async (call, use) => {
        if (call.prompt.includes("[p1]")) await use("raise_hand");
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(answers.slice(0, 6)).toEqual([
      cannotEnd([risk.name, tech.name, health.name], false),
      END_ALONE,
      cannotEnd([tech.name], true),
      cannotEnd([], true),
      MEETING_ENDED,
      "Sent.",
    ]);
    expect(promptsOf(tech.id)[1]).toMatch(MEETING_ENDED);
    expect(meetingEvents()).toEqual(["meeting_start", "meeting_end"]);
  });

  it("cannot end the meeting before it has heard what the colleague it called on said", async () => {
    const answers: string[] = [];
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("speak", { message: "[p1]", next: tech.id });
          await until(
            () =>
              [risk, health].every(({ id }) =>
                promptsOf(id).join("").includes("[t1]"),
              ) &&
              [risk, tech, health].every(
                ({ id }) => turnsEnded(id) === promptsOf(id).length,
              ),
          );
        }
        answers.push(await use("speak", { end: true }));
        return "";
      },
      [tech.id]: async (call, use) => {
        if (call.prompt.includes(CALLED_ON_LINE)) {
          await use("speak", { message: "[t1]" });
        }
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(answers).toEqual([cannotEnd([], true), MEETING_ENDED]);
    expect(promptsOf(pm.id)[1]).toContain("[t1]");
  });

  it("keeps the meeting going after a turn that started because everyone had heard and that sent a colleague to work without a word", async () => {
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("speak", { message: "[p1]" });
        } else if (call.prompt === everyoneHeardLine([])) {
          await use("propose_order", {
            symbol: "AAPL",
            side: "buy",
            quantity: 1,
            limitPrice: 100,
            validUntil: DATE,
            unfilledPlan: "",
            rationale: "",
          });
        } else await use("speak", { end: true });
        return "";
      },
      [risk.id]: async (call, use) => {
        if (!call.prompt.includes("[p1]")) await use("raise_hand");
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(promptsOf(pm.id).slice(1, 3)).toEqual([
      everyoneHeardLine([]),
      handsLine([risk.name]),
    ]);
    expect(meetingEvents()).toEqual(["meeting_start", "meeting_end"]);
  });

  it("ends the meeting by ending, without a word, the turn that started because everyone had heard, and is told so along with its next prompt", async () => {
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("speak", { message: "[p1]" });
          return "[pm-1]";
        }
        return "[pm-2]";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(promptsOf(pm.id)[1]).toBe(everyoneHeardLine([]));
    expect(kindsOf(pm.id)).toEqual([
      "meeting_start",
      "said",
      "note",
      "meeting_end",
      "note",
    ]);
    expect(meetingEvents()).toEqual(["meeting_start", "meeting_end"]);
    team.give(pm.id, "[more]");
    await team.settle();
    expect(promptsOf(pm.id)[2]).toBe(`${MEETING_ENDED}\n\n[more]`);
  });

  it("speaks and ends the meeting at once in a runner process for one agent", async () => {
    const answers: string[] = [];
    const team = await openTeam({
      [pm.id]: async (_, use) => {
        answers.push(
          await use("speak", { message: "[p1]", next: tech.id }),
          await use("speak", { end: true }),
          await use("speak", { message: "[p2]" }),
        );
        return "";
      },
    });
    await team.soloTurn(pm.id, "[solo]");
    expect(answers).toEqual(["Said.", MEETING_ENDED, "Said."]);
    expect(kindsOf(pm.id).at(-2)).toBe("meeting_end");
    expect(promptsOf(tech.id)).toEqual([]);
  });
});

describe("a meeting that the portfolio manager's failure interrupts", () => {
  it("is over at once, and work that started during it and ends after it is still reported", async () => {
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (!call.prompt.includes("[opening]")) return unavailable();
        await use("speak", { message: "[p1]" });
        return "";
      },
      [tech.id]: async (call, use) => {
        if (!call.prompt.includes("[p1]")) return "";
        await use("get_orders");
        await until(() => meetingEvents().includes("meeting_end"));
        return "[t-report]";
      },
      [health.id]: async (call, use) => {
        if (call.prompt.includes("[p1]")) await use("raise_hand");
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(team.unsolved().map(({ agentId }) => agentId)).toEqual([pm.id]);
    expect(kindsOf(pm.id)).not.toContain("meeting_end");
    expect(
      server.entries.find(({ body }) => body === "[t-report]"),
    ).toMatchObject({ kind: "report", toAgents: [pm.id] });
    expect(
      interruptedMeeting(runnerEventLines(folders, DATE), TEAM_SESSION),
    ).toEqual({
      calledOn: undefined,
    });
  });
});

describe("how a meeting works", () => {
  it("gives every agent except the portfolio manager the meeting rules once per meeting, right before the first speech that the agent hears at that meeting", async () => {
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("speak", { message: "[p1]" });
        } else if (call.prompt.includes("[t1]")) {
          await use("speak", { message: "[p3]" });
        } else if (
          call.prompt.includes(everyoneHeardLine([])) &&
          !inMessageLog("[p2]")
        ) {
          await use("speak", { message: "[p2]", next: tech.id });
        } else if (
          call.prompt.includes(everyoneHeardLine([])) &&
          !inMessageLog("[p4]")
        ) {
          await use("speak", { end: true });
          await use("speak", { message: "[p4]" });
        }
        return "";
      },
      [tech.id]: async (call, use) => {
        if (call.prompt.includes(CALLED_ON_LINE)) {
          await use("speak", { message: "[t1]" });
        }
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    for (const agent of [tech, health, risk]) {
      const text = promptsOf(agent.id).join("\n\n");
      expect(times(text, MEETING_RULES)).toBe(2);
      for (const first of ["[p1]", "[p4]"]) {
        expect(text).toContain(
          `${MEETING_RULES}\n\n${UNDELIVERED_HEADING}\n\n${pm.name} (to everyone): ${first}`,
        );
      }
    }
    expect(promptsOf(pm.id).join("\n")).not.toContain(MEETING_RULES);
  });
});
