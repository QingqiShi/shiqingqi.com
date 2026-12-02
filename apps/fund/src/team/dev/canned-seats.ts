import { addDays } from "#src/fund/ledger/add-days.ts";
import { addSessions } from "#src/fund/market/add-sessions.ts";
import type { PlatformClient } from "../platform-client.ts";
import { FLOOR_LINE } from "../room.ts";
import { playbookLine, RESUME_LINE, wrapUpLine } from "../run-meeting.ts";
import type { TeamFolders } from "../team-folders.ts";
import type { SessionCall } from "../team.ts";
import { MESSAGES_HEADING } from "../unheard.ts";
import { bashIn, callTool, writeCommand } from "./call-tool.ts";
import { cannedFirstDay } from "./canned-first-day.ts";
import { cannedStaffing } from "./canned-staffing.ts";
import {
  SIGN_OFF,
  SIGN_OFF_RESULT,
  pm,
  risk,
  ideaAnalyst,
  otherAnalyst,
  againstAnalyst,
  industrials,
  reminded,
  consumer,
  leaver,
  CANNED_TEAM,
  RUN,
  keptFile,
  handoverFile,
  handoverText,
  keptText,
  unawareEdit,
} from "./canned-team.ts";
import { ordersSchema, type Received } from "./check-record.ts";

/** The three sessions that end on `lastDate`. */
export function cannedDates(lastDate: string): string[] {
  return [addSessions(lastDate, -2), addSessions(lastDate, -1), lastDate];
}

/** Stops a canned run on purpose, so that the next run resumes it. */
export class CannedStop extends Error {}

/** What the canned seats share in a run: its turns, the marks they wait for, and the stop. */
export interface CannedRun {
  run: number;
  day: number;
  turns: Received[];
  flags: Set<string>;
  stoppedAt: number | undefined;
  /** Each tool call and each closing text takes seconds, as a person's would. */
  slow: boolean;
}

/** A number of 0 to 999 that is the same for a seat in every run. */
function seatNumber(seatId: string): number {
  let n = 0;
  for (const char of seatId) n = (n * 31 + char.charCodeAt(0)) % 1000;
  return n;
}

/**
 * The canned seats of the canned days: what each does and writes, by the
 * day, the run and what it is told. They work at the same time, so where a
 * check needs one thing to happen before another, a seat waits for it
 * (`until`), never for a fixed time. `answers` keeps the messages and tool
 * answers that the checks read.
 */
export function cannedSeats({
  folders,
  platform,
  dates,
  answers,
  now,
  setBack,
}: {
  folders: TeamFolders;
  platform: PlatformClient;
  dates: readonly string[];
  answers: Map<string, string>;
  now: () => CannedRun;
  /** The owner sets a file back on the site while the team works. */
  setBack: (path: string, version: number) => Promise<void>;
}): (call: SessionCall, turn: Received) => Promise<string> {
  const writeMinutes = (date: string, text = `[canned] minutes of ${date}`) =>
    bashIn(folders.files, writeCommand(`minutes/${date}.md`, text));

  const turnsOf = (seatId: string) =>
    now().turns.filter((turn) => turn.seat === seatId);
  const running = (seatId: string) =>
    turnsOf(seatId).some((turn) => turn.end === undefined);
  const idleBut = (...busy: string[]) =>
    CANNED_TEAM.every((seat) => busy.includes(seat.id) || !running(seat.id));

  const sleep = async (ms: number) => {
    const until = Date.now() + ms;
    for (;;) {
      if (now().stoppedAt !== undefined) throw new CannedStop("stopped");
      const left = until - Date.now();
      if (left <= 0) return;
      await new Promise((resolve) => setTimeout(resolve, Math.min(left, 25)));
    }
  };

  /** Waits for `holds`; throws when the run stops or it takes too long. */
  const until = async (holds: () => boolean, what: string) => {
    const limit = Date.now() + (now().slow ? 600_000 : 60_000);
    while (!holds()) {
      if (now().stoppedAt !== undefined) throw new CannedStop("stopped");
      if (Date.now() > limit) {
        throw new Error(`A canned seat waited too long for: ${what}.`);
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };

  /** A pause before a tool call or before the closing text. */
  const pause = (seatId: string, before: "tool" | "close") => {
    const n = seatNumber(seatId);
    if (now().slow) {
      return sleep(before === "tool" ? 1000 + (n % 2000) : 2500 + (n % 2500));
    }
    return sleep(before === "tool" ? 5 + (n % 20) : 20 + (n % 30));
  };

  const firstDay = cannedFirstDay({
    folders,
    dates,
    answers,
    now,
    turnsOf,
    running,
    until,
    writeMinutes,
  });

  const textOf = (turn: Received) => [turn.prompt, ...turn.answers].join("\n");
  const seen = (turn: Received, mark: string) => textOf(turn).includes(mark);

  /** Signs every order that waits for the risk officer. */
  async function signAll(
    tool: (name: string, input: Record<string, unknown>) => Promise<string>,
  ): Promise<void> {
    const { orders } = ordersSchema.parse(
      await platform.must(
        "get_orders",
        { status: ["proposed"], meetingId: platform.meetingId },
        risk.id,
      ),
    );
    for (const order of orders.filter((o) => o.signedBy === null)) {
      await tool("sign_off", {
        orderId: order.id,
        verdict: "approve",
        note: "[canned] within the policy",
      });
    }
  }

  async function playChair(
    call: SessionCall,
    turn: Received,
    tool: (name: string, input: Record<string, unknown>) => Promise<string>,
  ): Promise<string> {
    const { run, day } = now();
    const date = dates[day];
    const prompt = call.prompt;
    const order = (symbol: string, limitPrice: number) =>
      tool("propose_order", {
        symbol,
        side: "buy",
        quantity: 2,
        limitPrice,
        validUntil: addDays(date, 3),
        unfilledPlan: "[canned] try again next week",
        rationale: "[canned] a small first position",
      });
    // The chair works on until it has been shown every mark, so that the
    // analysts' reports it waits for never start a turn of their own.
    const pollFor = async (...marks: string[]) => {
      while (!marks.every((mark) => textOf(turn).includes(mark))) {
        await tool("get_status", {});
      }
    };
    const wrapUp = prompt.endsWith(wrapUpLine(folders.files, date));
    const opening = prompt.includes(playbookLine(folders.files));
    const send = (to: string, message: string) =>
      tool("send_message", { to: [to], message });

    if (day === 0) {
      const wrote = await firstDay.chair(prompt, tool, pollFor);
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
        // The chair lets an analyst go while a turn of it runs.
        await until(
          () => running(leaver.id) && running(reminded.id),
          "the two analysts at work",
        );
        await cannedStaffing.dismissLeaver(tool, answers, dates[2]);
        await cannedStaffing.hire(tool, answers, [industrials]);
        await send(industrials.id, "[msg-pm-ind-d2] Start on freight.");
        answers.set("pm-sent-ind-at", String(Date.now()));
        // The owner sets the first day's minutes file back a second time
        // while the team works, and the chair, which does not know,
        // changes the file after that.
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
        await pollFor(
          "[msg-energy-pm]",
          "[report-energy-d2]",
          "[report-util-d2]",
          "[report-ind-d2]",
        );
        return "[note-pm-d2-1] A quiet day.";
      }
      if (wrapUp) {
        return "[note-pm-d2-2] Nothing to decide today; nothing remains open.";
      }
    }
    if (day === 2 && run === RUN.day3Cut && opening) {
      answers.set("pm-d3-opening", prompt);
      await send(
        risk.id,
        "[msg-pm-risk] Review the risk policy against the limits.",
      );
      await until(() => running(risk.id), "the risk officer at work");
      await send(risk.id, "[msg-pm-risk-2] And the sector limits.");
      await send(consumer.id, "[msg-pm-cons] Check the consumer names.");
      await until(() => running(consumer.id), "the consumer analyst at work");
      await send(consumer.id, "[msg-pm-cons-2] And the retailers.");
      now().flags.add("pm-sent-cons-2");
      await tool("send_message", {
        to: [ideaAnalyst.id],
        message: "[msg-pm-tech] Work up your best idea in full.",
      });
      answers.set("pm-sent-tech-at", String(Date.now()));
      await tool("send_message", {
        to: [otherAnalyst.id],
        message: "[msg-pm-health] Review your sector.",
      });
      await pollFor("[msg-tech-pm]");
      now().flags.add("pm-saw-reply");
      await until(() => false, "the stop of the run");
    }
    if (day === 2 && run === RUN.day3Resume && prompt.includes(RESUME_LINE)) {
      answers.set("pm-resume", prompt);
      await until(
        () => now().flags.has("health-polling"),
        "the health analyst at work",
      );
      await until(
        () => idleBut(pm.id, otherAnalyst.id),
        "everyone else is idle",
      );
      answers.set(
        "speak-1",
        await tool("speak", {
          message: "[say-pm-1] Technology, present your idea.",
          next: ideaAnalyst.id,
        }),
      );
      answers.set("speak-1-at", String(Date.now()));
      now().flags.add("speak-1-answered");
      answers.set(
        "speak-2",
        await tool("speak", {
          message: "[say-pm-2] Health Care, your view of the sector?",
          next: otherAnalyst.id,
        }),
      );
      answers.set(
        "speak-3",
        await tool("speak", {
          message: "[say-pm-3] Financials, the case against.",
          next: againstAnalyst.id,
        }),
      );
      await until(() => !running(consumer.id), "the consumer analyst is idle");
      answers.set(
        "speak-4",
        await tool("speak", {
          message: "[say-pm-4] Industrials, anything on freight?",
          next: industrials.id,
        }),
      );
      await until(() => !running(risk.id), "the risk officer is idle");
      await order("AAPL", 100);
      now().flags.add("aapl-proposed");
      await pollFor(SIGN_OFF_RESULT);
      await tool("send_message", {
        to: [ideaAnalyst.id],
        message: "[msg-pm-tech-2] Check the supply chain before we meet again.",
      });
      answers.set("pm-meeting-1", textOf(turn));
      await pollFor("[report-health-2]");
      return "[note-pm-3] The first meeting is held.";
    }
    if (
      day === 2 &&
      run === RUN.day3Resume &&
      prompt.includes("[msg-tech-pm-2]")
    ) {
      await until(() => !running(risk.id), "the risk officer is idle");
      await order("MSFT", 100);
      await pollFor("[report-tech-3]");
      return "[note-pm-4] MSFT goes to the risk officer.";
    }
    if (
      day === 2 &&
      run === RUN.day3Resume &&
      prompt.includes(SIGN_OFF_RESULT)
    ) {
      answers.set("pm-after-sign-off", prompt);
      await until(() => idleBut(pm.id), "everyone else is idle");
      answers.set(
        "speak-5",
        await tool("speak", {
          message: "[say-pm-5] Second meeting: Technology, the supply chain?",
          next: ideaAnalyst.id,
        }),
      );
      await tool("bash", { command: writeMinutes(date) });
      return "[note-pm-5] The minutes are written.";
    }
    throw new Error(
      `No canned turn of the chair on day ${String(day)}, run ${String(run)}: ${prompt.slice(-200)}`,
    );
  }

  /** The canned seats: what each does and writes, by the day, the run and what it is told. */
  async function play(call: SessionCall, turn: Received): Promise<string> {
    const { run, day, flags } = now();
    const id = call.seat.id;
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

    if (id === pm.id) return close(await playChair(call, turn, tool));

    if (day === 0) return close(await firstDay.seat(call, turn, tool));
    if (day === 1) {
      if (id === reminded.id && seen(turn, "[msg-pm-energy-d2]")) {
        answers.set("energy-d2-first", call.prompt);
        answers.set(
          "energy-d2-reminders",
          await tool("get_reminders", { due: true }),
        );
        await until(() => answers.has("dismissed-at"), "the dismissal");
        answers.set("energy-d2-status", await tool("get_status", {}));
        await tool("send_message", {
          to: [pm.id],
          message: "[msg-energy-pm] The energy filings are checked.",
        });
        return close("[report-energy-d2] The reminder is done.");
      }
      if (id === leaver.id && seen(turn, "[msg-pm-util-d2]")) {
        await until(() => answers.has("dismissed-at"), "the dismissal");
        answers.set(
          "leaver-d2-after",
          await tool("bash", {
            command: writeCommand(handoverFile, handoverText),
          }),
        );
        return close("[report-util-d2] My handover notes are in my folder.");
      }
      if (id === industrials.id && seen(turn, "[msg-pm-ind-d2]")) {
        answers.set("ind-d2-first", call.prompt);
        return close("[report-ind-d2] Started on freight.");
      }
      throw new Error(`No canned turn for ${id} on the second day.`);
    }

    if (run === RUN.day3Cut) {
      if (id === risk.id && first) {
        answers.set("risk-first-prompt", call.prompt);
        answers.set(
          "hands-outside",
          [await tool("raise_hand", {}), await tool("lower_hand", {})].join(
            "\n",
          ),
        );
        while (!turn.answers.some((text) => text.includes("[msg-pm-risk-2]"))) {
          await tool("get_status", {});
        }
        answers.set("risk-first", turn.answers.join("\n"));
        return close("[note-risk-0] The policy is reviewed.");
      }
      if (id === consumer.id && first) {
        answers.set("consumer-first", call.prompt);
        await until(
          () => flags.has("pm-sent-cons-2"),
          "the second message to consumer",
        );
        return close("");
      }
      if (id === consumer.id && seen(turn, "[msg-pm-cons-2]")) {
        answers.set("consumer-second", call.prompt);
        return close("[report-cons-1] The consumer names are checked.");
      }
      if (id === ideaAnalyst.id && seen(turn, "[msg-pm-tech]")) {
        await until(() => running(otherAnalyst.id), "the health analyst works");
        await tool("bash", { command: writeCommand(keptFile, keptText) });
        await tool("send_message", {
          to: [pm.id],
          message: "[msg-tech-pm] NVDA, buy below 100.",
        });
        return close(
          "[report-tech-1] The idea is worked up; the memo stays in my folder.",
        );
      }
      if (id === otherAnalyst.id && seen(turn, "[msg-pm-health]")) {
        await until(
          () => turnsOf(ideaAnalyst.id).length > 0,
          "the technology analyst works",
        );
        await until(
          () => flags.has("pm-saw-reply") && idleBut(pm.id, otherAnalyst.id),
          "the chair saw the reply and everyone else is idle",
        );
        throw new CannedStop("stopped while the seats work by message");
      }
      throw new Error(`No canned turn for ${id} in run ${String(run)}.`);
    }

    // Day 3, the second run: the resume, two meetings and the sign-offs.
    if (id === risk.id) {
      if (seen(turn, SIGN_OFF)) {
        const msft = seen(turn, '"MSFT"');
        if (msft) await until(() => !running(pm.id), "the chair's turn ends");
        answers.set(msft ? "risk-msft" : "risk-aapl", textOf(turn));
        await signAll(tool);
        return close("[note-risk-sign] Signed within the policy.");
      }
      if (seen(turn, "[say-tech-1]") && !flags.has("risk-went-off")) {
        flags.add("risk-went-off");
        await tool("get_status", {});
        await until(() => flags.has("speak-1-answered"), "the chair's answer");
        return close("[note-risk-1] Exposure checked during the meeting.");
      }
      return close("[hear-risk] Nothing to add.");
    }
    if (id === ideaAnalyst.id) {
      if (seen(turn, FLOOR_LINE) && seen(turn, "[say-pm-1]")) {
        answers.set("tech-floor", call.prompt);
        await until(
          () =>
            flags.has("fin-raised") &&
            flags.has("energy-lowered") &&
            !running(risk.id),
          "the hands and an idle risk officer",
        );
        await tool("speak", { message: "[say-tech-1] Here is what I found." });
        answers.set(
          "tech-second-speak",
          await tool("speak", { message: "[say-tech-1b] One more thing." }),
        );
        return close("[note-tech-2] I have presented.");
      }
      if (seen(turn, "[msg-pm-tech-2]")) {
        await until(() => !running(pm.id), "the chair's turn ends");
        await tool("send_message", {
          to: [pm.id],
          message: "[msg-tech-pm-2] The supply chain holds; MSFT is cheaper.",
        });
        return close("[report-tech-3] The supply chain is checked.");
      }
      if (seen(turn, FLOOR_LINE) && seen(turn, "[say-pm-5]")) {
        await tool("speak", {
          message: "[say-tech-2] The supply chain holds.",
        });
        return close("[note-tech-4] I have presented again.");
      }
      return close("[hear-tech] Nothing to add.");
    }
    if (id === otherAnalyst.id && seen(turn, "[msg-pm-health]")) {
      answers.set("health-resume", call.prompt);
      await tool("send_message", {
        to: [pm.id],
        message: "[msg-health-pm] Hospitals look fine.",
      });
      flags.add("health-polling");
      while (!turn.answers.some((answer) => answer.includes(FLOOR_LINE))) {
        await tool("get_status", {});
      }
      answers.set("health-busy", turn.answers.join("\n"));
      await tool("speak", {
        message: "[say-health-1] Nothing to buy in health care.",
      });
      return close("[report-health-2] The sector is reviewed.");
    }
    if (id === againstAnalyst.id) {
      if (seen(turn, FLOOR_LINE)) {
        await tool("speak", {
          message: "[say-fin-1] At this price it is too dear.",
        });
        return close("[note-fin-1] I made the case against.");
      }
      if (seen(turn, "[say-pm-1]") && !flags.has("fin-raised")) {
        await tool("raise_hand", {});
        flags.add("fin-raised");
      }
      return close("[hear-fin] Nothing to add.");
    }
    if (id === reminded.id) {
      if (seen(turn, "[say-pm-1]") && !flags.has("energy-lowered")) {
        answers.set(
          "energy-hands",
          [await tool("raise_hand", {}), await tool("lower_hand", {})].join(
            "\n",
          ),
        );
        flags.add("energy-lowered");
      }
      return close("[hear-energy] Nothing to add.");
    }
    if (id === consumer.id) {
      if (seen(turn, "[say-pm-5]"))
        answers.set("consumer-meeting-2", call.prompt);
      if (seen(turn, "[say-pm-1]") && !flags.has("cons-spoke")) {
        flags.add("cons-spoke");
        answers.set(
          "consumer-speak",
          await tool("speak", { message: "[say-cons-1] May I add something?" }),
        );
        return close("[note-cons-2] I asked to speak.");
      }
      if (seen(turn, "[say-pm-4]") && !flags.has("cons-raised")) {
        await tool("raise_hand", {});
        flags.add("cons-raised");
      }
      return close("[hear-cons] Nothing to add.");
    }
    if (id === industrials.id && seen(turn, FLOOR_LINE)) {
      return close("[note-ind-1] Nothing on freight.");
    }
    if (call.prompt.includes(MESSAGES_HEADING)) {
      throw new Error(`No canned turn for ${id} with a message.`);
    }
    return close(`[hear-${id}] Nothing to add.`);
  }

  return play;
}
