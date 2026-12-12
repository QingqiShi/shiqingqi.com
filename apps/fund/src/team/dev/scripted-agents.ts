import { addDays } from "#src/fund/ledger/add-days.ts";
import { addTradingDays } from "#src/fund/market/add-trading-days.ts";
import { NO_IDEAL_PORTFOLIO } from "../finish-day.ts";
import { SESSION_WORK } from "../load-opening-facts.ts";
import { CALLED_ON_LINE } from "../meeting-rules.ts";
import { runnerEventLines } from "../runner-events.ts";
import type { ServerClient } from "../server-client.ts";
import type { TeamFolders } from "../team-folders.ts";
import type { AgentSessionCall } from "../team.ts";
import { ADDRESSED_HEADING } from "../undelivered.ts";
import { bashIn, callTool, inOwnFolder, writeCommand } from "./call-tool.ts";
import type { Received } from "./check-message-log.ts";
import { namesOrderOf } from "./checks.ts";
import { scriptedFirstDay } from "./scripted-first-day.ts";
import { scriptedResumedDay } from "./scripted-resumed-day.ts";
import { scriptedStaffing } from "./scripted-staffing.ts";
import {
  SIGN_OFF,
  pm,
  risk,
  ideaAnalyst,
  otherAnalyst,
  againstAnalyst,
  industrials,
  reminded,
  consumer,
  leaver,
  SCRIPTED_TEAM,
  TEAM_AFTER,
  PROCESS,
  syncedFile,
  handoverFile,
  handoverText,
  syncedText,
  unawareEdit,
} from "./scripted-team.ts";
import { ScriptedStop, scriptedWaits } from "./scripted-waits.ts";
import { signAllOrders } from "./sign-all-orders.ts";

/** The three trading days that end on `lastDate`. */
export function scriptedDates(lastDate: string): string[] {
  return [addTradingDays(lastDate, -2), addTradingDays(lastDate, -1), lastDate];
}

/** What the scripted agents share in a runner process: its turns, the marks they wait for, and the stop. */
export interface ScriptedProcess {
  processIndex: number;
  day: number;
  turns: Received[];
  flags: Set<string>;
  stoppedAt: number | undefined;
  /** Each tool call and each closing text takes seconds, as a person's would. */
  slow: boolean;
}

/**
 * The scripted agents of the scripted days. What each agent does and writes
 * depends on the day, the runner process and what it is told. The agents
 * work at the same time, so when a check needs one thing to happen before
 * another, an agent waits for that event (`until`) and never for a fixed
 * time. `answers` keeps the messages and tool answers that the checks read.
 */
export function scriptedAgents({
  folders,
  server,
  dates,
  answers,
  now,
  setBack,
}: {
  folders: TeamFolders;
  server: ServerClient;
  dates: readonly string[];
  answers: Map<string, string>;
  now: () => ScriptedProcess;
  /** The user sets a file back on the site while the team works. */
  setBack: (path: string, version: number) => Promise<void>;
}): (call: AgentSessionCall, turn: Received) => Promise<string> {
  const writeMinutes = (date: string, text = `[scripted] minutes of ${date}`) =>
    bashIn(folders.files, writeCommand(`minutes/${date}.md`, text));

  const turnsOf = (agentId: string) =>
    now().turns.filter((turn) => turn.agent === agentId);
  const running = (agentId: string) =>
    turnsOf(agentId).some((turn) => turn.end === undefined);
  /** How many turns of the agent the runner has ended in this runner process. */
  const ended = (agentId: string) => {
    const lines = runnerEventLines(folders, dates[now().day]);
    return lines
      .slice(lines.findLastIndex((line) => line.includes('"day_open"')))
      .filter(
        (line) =>
          line.includes('"event":"turn_end"') &&
          line.includes(`"agent":"${agentId}"`),
      ).length;
  };
  const idle = (agentId: string) => ended(agentId) === turnsOf(agentId).length;
  const wrote = (...marks: string[]) =>
    marks.every((mark) =>
      SCRIPTED_TEAM.some(({ id }) => {
        const turn = turnsOf(id).findIndex((given) =>
          given.wrote?.startsWith(`[${mark}]`),
        );
        return turn >= 0 && turn < ended(id);
      }),
    );
  /** Every agent except those in `busy` was delivered the mark and is idle. */
  const heard = (mark: string, ...busy: string[]) =>
    TEAM_AFTER.filter(({ id }) => !busy.includes(id)).every(
      ({ id }) =>
        idle(id) && turnsOf(id).some((turn) => turn.prompt.includes(mark)),
    );

  const { pause, until } = scriptedWaits(now);

  const firstDay = scriptedFirstDay({
    folders,
    dates,
    answers,
    now,
    turnsOf,
    wrote,
    until,
    writeMinutes,
  });

  const delivered = (turn: Received, mark: string) =>
    turn.prompt.includes(mark);

  async function playPm(
    call: AgentSessionCall,
    tool: (name: string, input: Record<string, unknown>) => Promise<string>,
  ): Promise<string> {
    const { processIndex, day } = now();
    const date = dates[day];
    const prompt = call.prompt;
    const order = (symbol: string, limitPrice: number) =>
      tool("propose_order", {
        symbol,
        side: "buy",
        quantity: 2,
        limitPrice,
        validUntil: addDays(date, 3),
        unfilledPlan: "[scripted] try again next week",
        rationale: "[scripted] a small first position",
      });
    const wrapUp = prompt.includes(NO_IDEAL_PORTFOLIO);
    const opening = prompt.includes(SESSION_WORK);
    const send = (to: string, message: string) =>
      tool("send_private_message", { to: [to], message });

    if (day === 0) {
      const wrote = await firstDay.pmReply(prompt, tool);
      if (wrote !== undefined) return wrote;
    }
    if (day === 1) {
      if (opening) {
        answers.set("pm-d2-opening", prompt);
        answers.set(
          "pm-d2-reminders",
          await tool("get_reminders", { due: true }),
        );
        await send(reminded.id, "[msg-pm-energy-d2] Your reminder is due.");
        await send(leaver.id, "[msg-pm-util-d2] Write a handover.");
        // The PM dismisses an analyst while that analyst is in a turn.
        await until(
          () => running(leaver.id) && running(reminded.id),
          "the two analysts busy",
        );
        await scriptedStaffing.dismissLeaver(tool, answers, dates[2]);
        await scriptedStaffing.hire(tool, answers, [industrials]);
        await send(industrials.id, "[msg-pm-ind-d2] Start on freight.");
        answers.set("pm-sent-ind-at", String(Date.now()));
        // The user sets the first day's minutes file back a second time
        // while the team works. Afterwards the PM, which does not know this,
        // changes the file.
        answers.set(
          "pm-d2-set-back",
          await tool("bash", {
            command: bashIn(folders.files, `cat minutes/${dates[0]}.md`),
          }),
        );
        await setBack(`minutes/${dates[0]}.md`, 2);
        await tool("bash", {
          command: writeMinutes(dates[0], unawareEdit),
        });
        await until(
          () => wrote("report-energy-d2", "report-util-d2", "report-ind-d2"),
          "the three reports",
        );
        return "[note-pm-d2-1] A quiet day.";
      }
      if (prompt.includes("[msg-energy-pm]")) {
        answers.set("pm-d2-reports", prompt);
        await send(reminded.id, "[msg-pm-energy-d2b] And the refiners?");
        return "[note-pm-d2-2] One more question.";
      }
      if (prompt.includes("[report-energy-d2b]")) {
        return "[note-pm-d2-3] Read.";
      }
      if (wrapUp) {
        return "[note-pm-d2-4] Nothing to decide today; nothing remains open.";
      }
    }
    if (day === 2 && processIndex === PROCESS.day3Cut && opening) {
      answers.set("pm-d3-opening", prompt);
      await send(
        risk.id,
        "[msg-pm-risk] Review the risk policy against the limits.",
      );
      await until(() => running(risk.id), "the risk officer busy");
      await send(risk.id, "[msg-pm-risk-2] And the sector limits.");
      now().flags.add("pm-sent-risk-2");
      await send(consumer.id, "[msg-pm-cons] Check the consumer names.");
      await until(() => running(consumer.id), "the consumer analyst busy");
      await send(consumer.id, "[msg-pm-cons-2] And the retailers.");
      now().flags.add("pm-sent-cons-2");
      await tool("send_private_message", {
        to: [ideaAnalyst.id],
        message: "[msg-pm-tech] Work up your best idea in full.",
      });
      answers.set("pm-sent-tech-at", String(Date.now()));
      await tool("send_private_message", {
        to: [otherAnalyst.id],
        message: "[msg-pm-health] Review your sector.",
      });
      await until(
        () => wrote("report-risk-0b", "report-cons-1", "report-tech-1"),
        "the reports of all but the health analyst",
      );
      await tool("get_status", {});
      now().flags.add("pm-looked");
      await until(() => false, "the stop of the runner process");
    }
    if (day === 2 && processIndex === PROCESS.day3Resume) {
      const turns = turnsOf(pm.id).length;
      const step = scriptedResumedDay({
        answers,
        flags: now().flags,
        wrote,
        heard,
        until,
        prompt,
        tool,
        order,
        send,
        writeMinutes: () => tool("bash", { command: writeMinutes(date) }),
        ordersFile: () =>
          tool("bash", { command: `cat ${folders.logs}/orders.json` }),
        date,
      }).at(turns - 1);
      if (step !== undefined && prompt.includes(step.on)) {
        answers.set(`pm-${String(turns)}`, prompt);
        return step.play();
      }
    }
    throw new Error(
      `No scripted turn of the PM on day ${String(day)}, process ${String(processIndex)}: ${prompt.slice(-200)}`,
    );
  }

  /** Plays the scripted agent of this call. What it does and writes depends on the day, the runner process and what it is told. */
  async function play(call: AgentSessionCall, turn: Received): Promise<string> {
    const { processIndex, day, flags } = now();
    const id = call.agent.id;
    const tool = async (name: string, input: Record<string, unknown>) => {
      await pause(id, "tool");
      const text = await callTool(turn, call.tools, name, input);
      turn.answeredAt.push(Date.now());
      return text;
    };
    const close = async (text: string) => {
      await pause(id, "close");
      return text;
    };
    const first = turnsOf(id).length === 1;

    if (id === pm.id) return close(await playPm(call, tool));

    if (day === 0) return close(await firstDay.agent(call, turn, tool));
    if (day === 1) {
      if (id === reminded.id && delivered(turn, "[msg-pm-energy-d2]")) {
        answers.set("energy-d2-first", call.prompt);
        answers.set(
          "energy-d2-reminders",
          await tool("get_reminders", { due: true }),
        );
        await until(() => answers.has("dismissed-at"), "the dismissal");
        answers.set("energy-d2-status", await tool("get_status", {}));
        await tool("send_private_message", {
          to: [pm.id],
          message: "[msg-energy-pm] The energy filings are checked.",
        });
        return close("[report-energy-d2] The reminder is done.");
      }
      if (id === reminded.id && delivered(turn, "[msg-pm-energy-d2b]")) {
        answers.set("energy-d2-second", call.prompt);
        return close("[report-energy-d2b] The refiners are fine.");
      }
      if (id === leaver.id && delivered(turn, "[msg-pm-util-d2]")) {
        await until(() => answers.has("dismissed-at"), "the dismissal");
        answers.set(
          "leaver-d2-after",
          await tool("bash", {
            command: inOwnFolder(
              folders,
              id,
              writeCommand(handoverFile, handoverText),
            ),
          }),
        );
        return close("[report-util-d2] My handover notes are in my folder.");
      }
      if (id === industrials.id && delivered(turn, "[msg-pm-ind-d2]")) {
        answers.set("ind-d2-first", call.prompt);
        return close("[report-ind-d2] Started on freight.");
      }
      throw new Error(`No scripted turn for ${id} on the second day.`);
    }

    if (processIndex === PROCESS.day3Cut) {
      if (id === risk.id && first) {
        answers.set("risk-first-prompt", call.prompt);
        answers.set(
          "hands-outside",
          [await tool("raise_hand", {}), await tool("lower_hand", {})].join(
            "\n",
          ),
        );
        await until(
          () => flags.has("pm-sent-risk-2"),
          "the second private message to the risk officer",
        );
        await tool("get_status", {});
        return close("[report-risk-0] The policy is reviewed.");
      }
      if (id === risk.id && delivered(turn, "[msg-pm-risk-2]")) {
        return close("[report-risk-0b] The sector limits are reviewed.");
      }
      if (id === consumer.id && first) {
        answers.set("consumer-first", call.prompt);
        await until(
          () => flags.has("pm-sent-cons-2"),
          "the second private message to consumer",
        );
        return close("");
      }
      if (id === consumer.id && delivered(turn, "[msg-pm-cons-2]")) {
        answers.set("consumer-second", call.prompt);
        return close("[report-cons-1] The consumer names are checked.");
      }
      if (id === ideaAnalyst.id && delivered(turn, "[msg-pm-tech]")) {
        await until(() => running(otherAnalyst.id), "the health analyst works");
        await tool("bash", {
          command: inOwnFolder(
            folders,
            id,
            writeCommand(syncedFile, syncedText),
          ),
        });
        await tool("send_private_message", {
          to: [pm.id],
          message: "[msg-tech-pm] NVDA, buy below 100.",
        });
        return close(
          "[report-tech-1] The idea is worked up; the memo stays in my folder.",
        );
      }
      if (id === otherAnalyst.id && delivered(turn, "[msg-pm-health]")) {
        await until(
          () => turnsOf(ideaAnalyst.id).length > 0,
          "the technology analyst works",
        );
        await until(
          () => flags.has("pm-looked"),
          "the PM's call after the others' reports",
        );
        throw new ScriptedStop(
          "stopped while the agents work by private message",
        );
      }
      throw new Error(
        `No scripted turn for ${id} in process ${String(processIndex)}.`,
      );
    }

    // Day 3, the second runner process: the resume, two meetings and the sign-offs.
    if (id === risk.id) {
      if (delivered(turn, SIGN_OFF)) {
        const msft = namesOrderOf(turn.prompt, "MSFT");
        if (msft) {
          await until(() => wrote("note-pm-11"), "the PM's turn ends");
        }
        answers.set(msft ? "risk-msft" : "risk-aapl", call.prompt);
        await signAllOrders(server, tool);
        return close(
          `[${msft ? "report" : "note"}-risk-sign] Signed within the policy.`,
        );
      }
      if (delivered(turn, "[say-tech-1]") && !flags.has("risk-went-off")) {
        await tool("get_status", {});
        flags.add("risk-went-off");
        await until(() => flags.has("pm-spoke-2"), "the PM's next speech");
        return close("[note-risk-1] Exposure checked during the meeting.");
      }
      return close("[hear-risk] Nothing to add.");
    }
    if (id === ideaAnalyst.id) {
      if (delivered(turn, CALLED_ON_LINE) && delivered(turn, "[say-pm-1]")) {
        answers.set("tech-called-on", call.prompt);
        await until(
          () =>
            flags.has("fin-raised") &&
            flags.has("energy-lowered") &&
            wrote("note-pm-4"),
          "the hands, and the end of the PM's turn",
        );
        await tool("speak", { message: "[say-tech-1] Here is what I found." });
        answers.set(
          "tech-second-speak",
          await tool("speak", { message: "[say-tech-1b] One more thing." }),
        );
        return close("[note-tech-2] I have presented.");
      }
      if (delivered(turn, "[msg-pm-tech-2]")) {
        await until(() => wrote("note-pm-10"), "the PM's turn ends");
        await tool("send_private_message", {
          to: [pm.id],
          message: "[msg-tech-pm-2] The supply chain holds; MSFT is cheaper.",
        });
        return close("[report-tech-3] The supply chain is checked.");
      }
      if (delivered(turn, CALLED_ON_LINE) && delivered(turn, "[say-pm-5]")) {
        await tool("speak", {
          message: "[say-tech-2] The supply chain holds.",
        });
        return close("[note-tech-4] I have presented again.");
      }
      return close("[hear-tech] Nothing to add.");
    }
    if (id === otherAnalyst.id && delivered(turn, "[msg-pm-health]")) {
      answers.set("health-resume", call.prompt);
      await tool("send_private_message", {
        to: [pm.id],
        message: "[msg-health-pm] Hospitals look fine.",
      });
      flags.add("health-busy");
      await until(() => flags.has("pm-denied"), "the PM's next turn");
      return close("[report-health-1] The sector is reviewed.");
    }
    if (id === otherAnalyst.id && delivered(turn, CALLED_ON_LINE)) {
      answers.set("health-called-on", call.prompt);
      await tool("speak", {
        message: "[say-health-1] Nothing to buy in health care.",
      });
      return close("[note-health-2] I have given my view.");
    }
    if (id === otherAnalyst.id && delivered(turn, "[say-pm-1]")) {
      await tool("get_status", {});
      flags.add("health-went-off");
      await until(() => flags.has("pm-spoke-2"), "the PM's next speech");
      return close("[note-health-1] The hospitals looked up.");
    }
    if (id === againstAnalyst.id) {
      if (delivered(turn, CALLED_ON_LINE)) {
        await tool("speak", {
          message: "[say-fin-1] At this price it is too dear.",
        });
        return close("[note-fin-1] I made the case against.");
      }
      if (delivered(turn, "[say-pm-1]")) {
        await tool("raise_hand", {});
        flags.add("fin-raised");
      }
      return close("[hear-fin] Nothing to add.");
    }
    if (id === reminded.id) {
      if (delivered(turn, "[say-pm-1]")) {
        await until(() => flags.has("pm-told-hand"), "the PM's turn");
        answers.set(
          "energy-hands",
          [await tool("raise_hand", {}), await tool("lower_hand", {})].join(
            "\n",
          ),
        );
        flags.add("energy-lowered");
      }
      if (delivered(turn, "[say-pm-3]")) {
        await tool("get_status", {});
        answers.set(
          "energy-private",
          await tool("send_private_message", {
            to: [pm.id],
            message: "[msg-energy-private] Not at a meeting.",
          }),
        );
        return close("[note-energy-1] I checked the sector.");
      }
      return close("[hear-energy] Nothing to add.");
    }
    if (id === consumer.id) {
      if (delivered(turn, "[say-pm-5]"))
        answers.set("consumer-meeting-2", call.prompt);
      if (delivered(turn, "[say-pm-1]")) {
        answers.set(
          "consumer-speak",
          await tool("speak", { message: "[say-cons-1] May I add something?" }),
        );
        return close("[note-cons-2] I asked to speak.");
      }
      if (delivered(turn, "[say-pm-4]")) {
        await until(() => flags.has("pm-told-silence"), "the PM's turn");
        await tool("raise_hand", {});
        flags.add("cons-raised");
      }
      return close("[hear-cons] Nothing to add.");
    }
    if (id === industrials.id && delivered(turn, CALLED_ON_LINE)) {
      return close("[note-ind-1] Nothing on freight.");
    }
    if (call.prompt.includes(ADDRESSED_HEADING)) {
      throw new Error(`No scripted turn for ${id} with a private message.`);
    }
    return close(`[hear-${id}] Nothing to add.`);
  }

  return play;
}
