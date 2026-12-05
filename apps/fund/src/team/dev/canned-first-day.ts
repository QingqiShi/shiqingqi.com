import { playbookLine, RESUME_LINE } from "../run-meeting.ts";
import type { TeamFolders } from "../team-folders.ts";
import type { SessionCall } from "../team.ts";
import { inOwnFolder, writeCommand } from "./call-tool.ts";
import { type CannedRun } from "./canned-seats.ts";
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
import { CannedStop } from "./canned-waits.ts";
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
  /** True once a turn of this run has written a text with each mark, and its seat's turn has ended. */
  wrote: (...marks: string[]) => boolean;
  until: (holds: () => boolean, what: string) => Promise<void>;
  writeMinutes: (date: string, text?: string) => string;
}

/**
 * The first day of the canned days in two runs. In the first the chair
 * hires three analysts and sends two of them work, and a failure of the
 * program cuts the run off while one of them works and after the other has
 * ended its first turn. The second carries the session on: the chair hires
 * the rest, which fills the team, is refused a seventh hire and sends every
 * analyst work and drafts the minutes; every hire keeps a file in its own
 * folder, and the session ends on the minutes the chair writes in its last
 * turn.
 */
export function cannedFirstDay({
  folders,
  dates,
  answers,
  now,
  turnsOf,
  wrote,
  until,
  writeMinutes,
}: CannedKit) {
  const date = dates[0];
  const firstEnded = (seatId: string) =>
    turnsOf(seatId).some((turn) => turn.end !== undefined);
  const send = (tool: CannedTool, to: string, message: string) =>
    tool("send_message", { to: [to], message });

  /** The chair's turn of the first day, or undefined when it has none for the prompt. */
  async function chair(
    prompt: string,
    tool: CannedTool,
  ): Promise<string | undefined> {
    const { run } = now();
    const opening = prompt.includes(playbookLine(folders.files));
    if (run === RUN.day1Cut && opening) {
      answers.set("pm-d1-opening", prompt);
      await cannedStaffing.hire(tool, answers, BEFORE_CUT);
      await send(
        tool,
        ideaAnalyst.id,
        "[msg-pm-tech-d1a] Start on your sector.",
      );
      await send(tool, otherAnalyst.id, "[msg-pm-health-d1] Start on yours.");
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
      await send(
        tool,
        ideaAnalyst.id,
        "[msg-pm-tech-d1] What did you find this morning?",
      );
      await send(
        tool,
        consumer.id,
        "[msg-pm-cons-d1] Any change in the consumer names?",
      );
      await send(
        tool,
        againstAnalyst.id,
        "[msg-pm-fin-d1] Start on the banks.",
      );
      await send(tool, reminded.id, "[msg-pm-energy] Look at the refiners.");
      await send(tool, leaver.id, "[msg-pm-util-d1] Start on the utilities.");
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
        command: writeMinutes(date, "[canned] a draft of the minutes"),
      });
      await until(
        () =>
          wrote(
            "report-health-d1",
            "report-tech-d1",
            "report-fin-d1",
            "report-energy-d1",
            "report-util-d1",
          ),
        "the reports of all but the consumer analyst",
      );
      return "[note-pm-d1-1] Everyone has work.";
    }
    if (prompt.includes("[report-util-d1]")) {
      answers.set("pm-d1-reports", prompt);
      await until(
        () => wrote("report-cons-d1"),
        "the consumer analyst's report",
      );
      return "[note-pm-d1-2] Read.";
    }
    if (prompt.includes("[msg-cons-pm]")) {
      await tool("bash", { command: writeMinutes(date) });
      return "[note-pm-d1-mail] Noted; the minutes are written.";
    }
    return undefined;
  }

  /** The turn of a seat other than the chair on the first day. */
  async function seat(
    call: SessionCall,
    turn: Received,
    tool: CannedTool,
  ): Promise<string> {
    const id = call.seat.id;
    const seen = (mark: string) => textOf(turn).includes(mark);
    const keep = () =>
      tool("bash", {
        command: inOwnFolder(
          folders,
          id,
          writeCommand(firstDayFile, firstDayText(call.seat)),
        ),
      });
    if (now().run === RUN.day1Cut) {
      if (id === ideaAnalyst.id && seen("[msg-pm-tech-d1a]")) {
        await keep();
        return "[report-tech-d1a] Started on technology.";
      }
      if (id === otherAnalyst.id && seen("[msg-pm-health-d1]")) {
        await until(
          () =>
            answers.has(`hired-${againstAnalyst.id}-at`) &&
            firstEnded(ideaAnalyst.id),
          "the first hires, and the technology analyst's first turn ended",
        );
        throw new CannedStop("stopped after the first hires");
      }
      throw new Error(`No canned turn for ${id} in the first run.`);
    }
    if (id === otherAnalyst.id && seen("[msg-pm-health-d1]")) {
      answers.set("health-d1-resume", call.prompt);
      await keep();
      return "[report-health-d1] Started on health care.";
    }
    if (id === ideaAnalyst.id && seen("[msg-pm-tech-d1]")) {
      answers.set("tech-d1-resume", call.prompt);
      await keep();
      return "[report-tech-d1] Nothing new since this morning.";
    }
    if (id === consumer.id && seen("[msg-pm-cons-d1]")) {
      await until(() => wrote("note-pm-d1-1"), "the chair's first turn ends");
      await keep();
      await send(tool, pm.id, "[msg-cons-pm] No change.");
      return "[report-cons-d1] No change.";
    }
    if (id === againstAnalyst.id && seen("[msg-pm-fin-d1]")) {
      await keep();
      return "[report-fin-d1] Started on the banks.";
    }
    if (id === reminded.id && seen("[msg-pm-energy]")) {
      await keep();
      return "[report-energy-d1] The refiners look fine.";
    }
    if (id === leaver.id && seen("[msg-pm-util-d1]")) {
      answers.set("leaver-d1-first", call.prompt);
      await tool("bash", {
        command: inOwnFolder(folders, id, writeCommand(leaverFile, leaverText)),
      });
      await keep();
      return "[report-util-d1] My notes are in my folder.";
    }
    throw new Error(`No canned turn for ${id} on the first day.`);
  }

  return { chair, seat };
}
