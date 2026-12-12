import { NO_IDEAL_PORTFOLIO } from "../finish-day.ts";
import { SESSION_WORK } from "../load-opening-facts.ts";
import { RESUME_LINE } from "../run-team-session.ts";
import type { TeamFolders } from "../team-folders.ts";
import type { AgentSessionCall } from "../team.ts";
import { inOwnFolder, writeCommand } from "./call-tool.ts";
import { textOf, type Received } from "./check-message-log.ts";
import { type ScriptedProcess } from "./scripted-agents.ts";
import { scriptedStaffing } from "./scripted-staffing.ts";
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
  PROCESS,
} from "./scripted-team.ts";
import { ScriptedStop } from "./scripted-waits.ts";

export type ScriptedTool = (
  name: string,
  input: Record<string, unknown>,
) => Promise<string>;

/** What the scripted agents of a day share with the agents of the other days. */
export interface ScriptedKit {
  folders: TeamFolders;
  dates: readonly string[];
  answers: Map<string, string>;
  now: () => ScriptedProcess;
  /** The agent's turns in this runner process. */
  turnsOf: (agentId: string) => Received[];
  /** True when, for each mark, a turn in this runner process has written text with that mark and its agent's turn has ended. */
  wrote: (...marks: string[]) => boolean;
  until: (holds: () => boolean, what: string) => Promise<void>;
  writeMinutes: (date: string, text?: string) => string;
}

/**
 * The first scripted day, played in two runner processes.
 *
 * In the first, the PM hires three analysts and sends two of them work. A
 * scripted stop then interrupts the runner process, while one of the two is
 * working and after the other has ended its first turn.
 *
 * The second resumes the team session. The PM hires the rest, which fills
 * the team, and is denied a seventh hire. It sends every analyst work and
 * drafts the minutes. Every hire keeps a file in its own folder. The team
 * session ends on the minutes the PM writes in its last turn.
 */
export function scriptedFirstDay({
  folders,
  dates,
  answers,
  now,
  turnsOf,
  wrote,
  until,
  writeMinutes,
}: ScriptedKit) {
  const date = dates[0];
  const firstEnded = (agentId: string) =>
    turnsOf(agentId).some((turn) => turn.end !== undefined);
  const send = (tool: ScriptedTool, to: string, message: string) =>
    tool("send_private_message", { to: [to], message });

  /** The PM's scripted turn on the first day for this prompt, or undefined when none is scripted. */
  async function pmReply(
    prompt: string,
    tool: ScriptedTool,
  ): Promise<string | undefined> {
    const { processIndex } = now();
    const opening = prompt.includes(SESSION_WORK);
    if (processIndex === PROCESS.day1Cut && opening) {
      answers.set("pm-d1-opening", prompt);
      await scriptedStaffing.hire(tool, answers, BEFORE_CUT);
      await send(
        tool,
        ideaAnalyst.id,
        "[msg-pm-tech-d1a] Start on your sector.",
      );
      await send(tool, otherAnalyst.id, "[msg-pm-health-d1] Start on yours.");
      await until(() => false, "the stop of the runner process");
    }
    if (processIndex !== PROCESS.day1Resume) return undefined;
    if (opening && prompt.includes(RESUME_LINE)) {
      answers.set("pm-d1-resume", prompt);
      await scriptedStaffing.hire(
        tool,
        answers,
        HIRES.filter((agent) => !BEFORE_CUT.includes(agent)),
      );
      answers.set(
        "hire-denied",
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
        agent: reminded.id,
        dueOn: dates[1],
        body: reminder,
      });
      await tool("set_reminder", {
        agent: leaver.id,
        dueOn: dates[2],
        body: leaverReminder,
      });
      await tool("bash", {
        command: writeMinutes(date, "[scripted] a draft of the minutes"),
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
    if (prompt.includes(NO_IDEAL_PORTFOLIO)) {
      return "[note-pm-d1-checks] No portfolio yet: the analysts have only started.";
    }
    return undefined;
  }

  /** The scripted turn of an agent other than the PM on the first day. */
  async function agent(
    call: AgentSessionCall,
    turn: Received,
    tool: ScriptedTool,
  ): Promise<string> {
    const id = call.agent.id;
    const delivered = (mark: string) => textOf(turn).includes(mark);
    const keep = () =>
      tool("bash", {
        command: inOwnFolder(
          folders,
          id,
          writeCommand(firstDayFile, firstDayText(call.agent)),
        ),
      });
    if (now().processIndex === PROCESS.day1Cut) {
      if (id === ideaAnalyst.id && delivered("[msg-pm-tech-d1a]")) {
        await keep();
        return "[report-tech-d1a] Started on technology.";
      }
      if (id === otherAnalyst.id && delivered("[msg-pm-health-d1]")) {
        await until(
          () =>
            answers.has(`hired-${againstAnalyst.id}-at`) &&
            firstEnded(ideaAnalyst.id),
          "the first hires, and the technology analyst's first turn ended",
        );
        throw new ScriptedStop("stopped after the first hires");
      }
      throw new Error(
        `No scripted turn for ${id} in the first runner process.`,
      );
    }
    if (id === otherAnalyst.id && delivered("[msg-pm-health-d1]")) {
      answers.set("health-d1-resume", call.prompt);
      await keep();
      return "[report-health-d1] Started on health care.";
    }
    if (id === ideaAnalyst.id && delivered("[msg-pm-tech-d1]")) {
      answers.set("tech-d1-resume", call.prompt);
      await keep();
      return "[report-tech-d1] Nothing new since this morning.";
    }
    if (id === consumer.id && delivered("[msg-pm-cons-d1]")) {
      await until(() => wrote("note-pm-d1-1"), "the PM's first turn ends");
      await keep();
      await send(tool, pm.id, "[msg-cons-pm] No change.");
      return "[report-cons-d1] No change.";
    }
    if (id === againstAnalyst.id && delivered("[msg-pm-fin-d1]")) {
      await keep();
      return "[report-fin-d1] Started on the banks.";
    }
    if (id === reminded.id && delivered("[msg-pm-energy]")) {
      await keep();
      return "[report-energy-d1] The refiners look fine.";
    }
    if (id === leaver.id && delivered("[msg-pm-util-d1]")) {
      answers.set("leaver-d1-first", call.prompt);
      await tool("bash", {
        command: inOwnFolder(folders, id, writeCommand(leaverFile, leaverText)),
      });
      await keep();
      return "[report-util-d1] My notes are in my folder.";
    }
    throw new Error(`No scripted turn for ${id} on the first day.`);
  }

  return { pmReply, agent };
}
