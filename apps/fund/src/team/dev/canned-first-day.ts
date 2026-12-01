import { playbookLine, RESUME_LINE, wrapUpLine } from "../run-meeting.ts";
import type { TeamFolders } from "../team-folders.ts";
import type { SessionCall } from "../team.ts";
import { writeCommand } from "./call-tool.ts";
import { CannedStop, type CannedRun } from "./canned-seats.ts";
import { cannedStaffing } from "./canned-staffing.ts";
import {
  againstAnalyst,
  BEFORE_CUT,
  consumer,
  firstDayFile,
  firstDayText,
  HIRES,
  ideaAnalyst,
  industrials,
  leaver,
  leaverFile,
  leaverReminder,
  leaverText,
  otherAnalyst,
  pm,
  reminded,
  reminder,
  RUN,
} from "./canned-team.ts";
import { textOf, type Received } from "./check-record.ts";

export type CannedTool = (
  name: string,
  input: Record<string, unknown>,
) => Promise<string>;

/** What the canned seats of a day share with the seats of the other days. */
export interface CannedKit {
  folders: TeamFolders;
  dates: readonly string[];
  answers: Map<string, string>;
  now: () => CannedRun;
  /** The seat's turns in this run. */
  turnsOf: (seatId: string) => Received[];
  running: (seatId: string) => boolean;
  everyFirstTurnStarted: () => boolean;
  until: (holds: () => boolean, what: string) => Promise<void>;
  writeMinutes: (date: string, text?: string) => string;
}

/**
 * The first day of the canned days in two runs. In the first the chair
 * hires three analysts, and a failure of the program cuts the run off while
 * one of them works and after another has ended its first turn. The second
 * resumes the day: the chair hires the rest, which fills the team, is
 * refused a seventh hire, messages two of its analysts and wraps up twice,
 * and every hire keeps a file in its own folder.
 */
export function cannedFirstDay({
  folders,
  dates,
  answers,
  now,
  turnsOf,
  running,
  everyFirstTurnStarted,
  until,
  writeMinutes,
}: CannedKit) {
  const date = dates[0];
  const firstEnded = (seatId: string) =>
    turnsOf(seatId).some((turn) => turn.end !== undefined);

  /** The chair's turn of the first day, or undefined when it has none for the prompt. */
  async function chair(
    prompt: string,
    tool: CannedTool,
  ): Promise<string | undefined> {
    const { run } = now();
    const wrapUp = prompt.endsWith(wrapUpLine(folders.files, date));
    const opening = prompt.includes(playbookLine(folders.files)) && !wrapUp;
    if (run === RUN.day1Cut && opening) {
      answers.set("pm-d1-opening", prompt);
      await until(everyFirstTurnStarted, "every first turn of the day");
      await cannedStaffing.hire(tool, answers, BEFORE_CUT);
      await until(() => false, "the stop of the run");
    }
    if (run !== RUN.day1Resume) return undefined;
    if (opening && prompt.includes(RESUME_LINE)) {
      answers.set("pm-d1-resume", prompt);
      await cannedStaffing.hire(
        tool,
        answers,
        HIRES.filter((seat) => !BEFORE_CUT.includes(seat)),
      );
      answers.set(
        "hire-refused",
        await tool("hire_analyst", {
          name: industrials.name,
          brief: industrials.brief,
        }),
      );
      await tool("send_message", {
        to: [ideaAnalyst.id],
        message: "[msg-pm-tech-d1] What did you find this morning?",
      });
      answers.set("pm-sent-tech-d1-at", String(Date.now()));
      await until(
        () => HIRES.every((seat) => turnsOf(seat.id).length > 0),
        "every hire's turn in this run",
      );
      await tool("send_message", {
        to: [consumer.id],
        message: "[msg-pm-cons-d1] Any change in the consumer names?",
      });
      await tool("set_reminder", {
        seat: reminded.id,
        dueOn: dates[1],
        body: reminder,
      });
      await tool("set_reminder", {
        seat: leaver.id,
        dueOn: dates[2],
        body: leaverReminder,
      });
      await tool("bash", {
        command: writeMinutes(date, "[canned] minutes written too early"),
      });
      return "[note-pm-d1-1] One question out.";
    }
    if (prompt.includes("[msg-cons-pm]")) {
      return "[note-pm-d1-mail] Noted.";
    }
    if (wrapUp && !answers.has("d1-wrap-1")) {
      answers.set("d1-wrap-1", prompt);
      await tool("send_message", {
        to: [reminded.id],
        message: "[msg-pm-energy] One more thing: the refiners.",
      });
      return "[note-pm-d1-2] Energy has one more question.";
    }
    if (wrapUp) {
      await tool("bash", { command: writeMinutes(date) });
      return "[note-pm-d1-3] The minutes are written.";
    }
    return undefined;
  }

  /** The turn of a seat other than the chair on the first day. */
  async function seat(
    call: SessionCall,
    turn: Received,
    tool: CannedTool,
    first: boolean,
  ): Promise<string> {
    const id = call.seat.id;
    const seen = (mark: string) => textOf(turn).includes(mark);
    const keep = () =>
      tool("bash", {
        command: writeCommand(firstDayFile, firstDayText(call.seat)),
      });
    if (now().run === RUN.day1Cut) {
      if (id === otherAnalyst.id) {
        await until(() => false, "the stop of the run");
      }
      if (id === againstAnalyst.id) {
        await until(
          () =>
            answers.has(`hired-${againstAnalyst.id}-at`) &&
            firstEnded(ideaAnalyst.id) &&
            running(otherAnalyst.id),
          "the first hires, one of them at work",
        );
        throw new CannedStop("stopped after the first hires");
      }
      return "";
    }
    if (id === ideaAnalyst.id && seen("[msg-pm-tech-d1]")) {
      answers.set("tech-d1-resume", call.prompt);
      await keep();
      return "[note-tech-d1] Nothing new since this morning.";
    }
    if (id === consumer.id && seen("[msg-pm-cons-d1]")) {
      await until(() => !running(pm.id), "the chair's turn ends");
      await keep();
      await tool("send_message", {
        to: [pm.id],
        message: "[msg-cons-pm] No change.",
      });
      return "[note-cons-d1] No change.";
    }
    if (id === reminded.id && seen("[msg-pm-energy]")) {
      return "[note-energy-d1] The refiners look fine.";
    }
    if (id === leaver.id && first) {
      answers.set("leaver-d1-first", call.prompt);
      await tool("bash", { command: writeCommand(leaverFile, leaverText) });
      await keep();
      return "[note-util-d1] My notes are in my folder.";
    }
    // The consumer analyst calls nothing in its first turn, so that the
    // chair's message reaches it in a new turn.
    if (first && id !== consumer.id && HIRES.some((hire) => hire.id === id)) {
      await keep();
    }
    return "";
  }

  return { chair, seat };
}
