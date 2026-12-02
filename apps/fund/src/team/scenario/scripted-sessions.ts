import path from "node:path";
import { z } from "zod";
import { FLOOR_LINE } from "../room.ts";
import type { Roster } from "../roster.ts";
import {
  playbookLine,
  signOffRequest,
  signOffResult,
  wrapUpLine,
} from "../run-meeting.ts";
import { seatPrivateDir, type TeamFolders } from "../team-folders.ts";
import type { SeatSessions, SeatTool, SessionCall } from "../team.ts";
import type {
  ScenarioAction,
  ScenarioMeeting,
  ScenarioTurn,
} from "./load-scenario.ts";

const firstParagraph = (text: string) => text.split("\n\n")[0];
const SIGN_OFF = firstParagraph(signOffRequest([]));
const SIGN_OFF_RESULT = firstParagraph(signOffResult([]));
const waitingSchema = z.array(z.object({ id: z.string(), symbol: z.string() }));

const quote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;

type On = ScenarioTurn["on"] | "wrapUp";

type SignOff = Extract<ScenarioAction, { signOff: unknown }>["signOff"];

/** Something a scripted seat answers, and the text that brought it. */
interface Trigger {
  on: On;
  text: string;
}

/**
 * What a text that a seat got asks it to answer: in its turn's message
 * (`opening`) or under `Meanwhile:` in a tool answer. The reminder that
 * no one has work left and there are no minutes (`wrapUp`) plays the
 * script's `agenda` turn. The opening is the turn that tells the seat to
 * read the playbook (`playbook`).
 */
function triggersIn(
  text: string,
  role: string,
  opening: boolean,
  { wrapUp, playbook }: { wrapUp: string; playbook: string },
): Trigger[] {
  const found: Trigger[] = [];
  if (role === "risk" && text.includes(SIGN_OFF)) {
    found.push({ on: "signOff", text });
  }
  if (role !== "pm") {
    if (text.includes(FLOOR_LINE)) found.push({ on: "reply", text });
    return found;
  }
  if (text.includes(SIGN_OFF_RESULT)) found.push({ on: "afterSignOff", text });
  if (opening && text.endsWith(wrapUp)) found.push({ on: "wrapUp", text });
  else if (opening && text.includes(playbook)) {
    found.push({ on: "opening", text });
  }
  return found;
}

/** The orders of a sign-off request in `text`. */
function waitingIn(text: string): z.infer<typeof waitingSchema> {
  const after = text.slice(text.indexOf(SIGN_OFF) + SIGN_OFF.length).trim();
  return waitingSchema.parse(JSON.parse(after.split("\n\n")[0]));
}

/**
 * The seats of a past meeting, played from a script with no model: each
 * thing a seat is asked to answer, in its turn's message or under
 * `Meanwhile:` in a tool answer, takes the next scripted turn of that seat
 * for it, does its actions with the seat's own tools, and says its text. The day of a
 * script ends as it did when the meeting closed after its minutes turn:
 * an agenda that proposes no order is played together with the minutes
 * turn; after one that proposes orders, the minutes turn plays with the
 * last decision of the risk officer that the script has; and the minutes
 * turn writes what it says to the minutes file when none of its actions
 * writes that file.
 */
export class ScriptedSessions implements SeatSessions {
  readonly #folders: TeamFolders;
  readonly #roster: Roster;
  #meeting: ScenarioMeeting | undefined;
  #turns: ScenarioTurn[] = [];
  /**
   * Sign-offs of the script for orders not proposed yet: the risk officer
   * is asked about each order as soon as it is proposed, and a script's
   * turn may decide on several.
   */
  #laterSignOffs: SignOff[] = [];
  /** The orders signed in this meeting, which a later turn of the script may name again. */
  readonly #signed = new Set<string>();
  /** The agenda proposed orders: the minutes turn waits for the decisions on them. */
  #minutesAfterSignOff = false;

  constructor(folders: TeamFolders, roster: Roster) {
    this.#folders = folders;
    this.#roster = roster;
  }

  /** Sets the script of the next meeting. */
  play(meeting: ScenarioMeeting): void {
    this.#meeting = meeting;
    this.#turns = [...meeting.turns];
    this.#laterSignOffs = [];
    this.#signed.clear();
    this.#minutesAfterSignOff = false;
  }

  /** Throws when a scripted turn of the meeting was not played. */
  checkDone(): void {
    const left = [
      ...this.#turns.map((turn) => `${turn.seat} (${turn.on})`),
      ...this.#laterSignOffs.map((later) => `the sign-off of ${later.symbol}`),
    ];
    if (left.length > 0) {
      throw new Error(
        `The meeting of ${this.#meeting?.date ?? "?"} ended with turns not played: ${left.join(", ")}.`,
      );
    }
  }

  stop(): void {
    this.#turns = [];
    this.#laterSignOffs = [];
  }

  #take(seatId: string, on: ScenarioTurn["on"]): ScenarioTurn | undefined {
    const index = this.#turns.findIndex(
      (turn) => turn.seat === seatId && turn.on === on,
    );
    return index < 0 ? undefined : this.#turns.splice(index, 1)[0];
  }

  /**
   * The turns of the script that answer `on`. A trigger the script has no
   * turn left for is passed over, but for the reminder to write minutes.
   */
  #turnsFor(seatId: string, on: On, date: string): ScenarioTurn[] {
    const turns: ScenarioTurn[] = [];
    if (on === "wrapUp") {
      const agenda = this.#take(seatId, "agenda");
      if (agenda !== undefined) turns.push(agenda);
      if (agenda?.actions.some((a) => "propose" in a) === true) {
        this.#minutesAfterSignOff = true;
      } else {
        const minutes = this.#take(seatId, "minutes");
        if (minutes !== undefined) turns.push(minutes);
      }
      if (turns.length === 0) {
        throw new Error(
          `The script of ${date} has no agenda or minutes turn left for ${seatId}.`,
        );
      }
      return turns;
    }
    const turn = this.#take(seatId, on);
    if (turn !== undefined) turns.push(turn);
    const decided =
      this.#laterSignOffs.length === 0 &&
      !this.#turns.some(
        (left) =>
          left.on === "signOff" ||
          (left.seat === seatId && left.on === "afterSignOff"),
      );
    if (on === "afterSignOff" && this.#minutesAfterSignOff && decided) {
      this.#minutesAfterSignOff = false;
      const minutes = this.#take(seatId, "minutes");
      if (minutes !== undefined) turns.push(minutes);
    }
    return turns;
  }

  async run(call: SessionCall): Promise<string> {
    const meeting = this.#meeting;
    if (meeting === undefined) {
      throw new Error("No script is set: call play first.");
    }
    const marks = {
      wrapUp: wrapUpLine(this.#folders.files, meeting.date),
      playbook: playbookLine(this.#folders.files),
    };
    const answers: string[] = [];
    const queue = triggersIn(call.prompt, call.seat.role, true, marks);
    let read = 0;
    let say = "";
    while (queue.length > 0) {
      const trigger = queue.shift();
      if (trigger === undefined) break;
      const turns =
        trigger.on === "signOff" &&
        (await this.#signLater(call, trigger.text, answers))
          ? []
          : this.#turnsFor(call.seat.id, trigger.on, meeting.date);
      for (const turn of turns) {
        for (const action of turn.actions) {
          await this.#act(call, action, trigger, answers);
        }
        const minutesFile = `minutes/${meeting.date}.md`;
        if (
          turn.on === "minutes" &&
          !turn.actions.some(
            (action) => "write" in action && action.write.path === minutesFile,
          )
        ) {
          await this.#act(
            call,
            { write: { path: minutesFile, text: turn.say } },
            trigger,
            answers,
          );
        }
        say = turn.say;
        // Only speak is heard at a meeting, so a reply is said with it.
        if (
          trigger.on === "reply" &&
          !turn.actions.some((action) => "speak" in action)
        ) {
          await this.#act(
            call,
            { speak: { message: turn.say } },
            trigger,
            answers,
          );
          say = "";
        }
      }
      for (; read < answers.length; read += 1) {
        queue.push(
          ...triggersIn(answers[read] ?? "", call.seat.role, false, marks),
        );
      }
    }
    return say;
  }

  /**
   * Signs the orders of a sign-off request that a turn played before
   * decided on. True when that covers every order of the request.
   */
  async #signLater(
    call: SessionCall,
    request: string,
    answers: string[],
  ): Promise<boolean> {
    const waiting = waitingIn(request);
    let covered = 0;
    for (const order of waiting) {
      const later = this.#laterSignOffs.find(
        (candidate) => candidate.symbol === order.symbol,
      );
      if (later === undefined) continue;
      this.#laterSignOffs = this.#laterSignOffs.filter((x) => x !== later);
      this.#signed.add(order.id);
      const { verdict, note } = later;
      answers.push(
        await callTool(call.tools, call.seat.id, "sign_off", {
          orderId: order.id,
          verdict,
          note,
        }),
      );
      covered += 1;
    }
    return waiting.length > 0 && covered === waiting.length;
  }

  async #act(
    call: SessionCall,
    action: ScenarioAction,
    trigger: Trigger,
    answers: string[],
  ): Promise<void> {
    const callNamed = async (name: string, input: Record<string, unknown>) => {
      answers.push(await callTool(call.tools, call.seat.id, name, input));
    };
    if ("speak" in action) {
      const { message, next, to = [] } = action.speak;
      const targets =
        next !== undefined
          ? [next]
          : to.includes("everyone")
            ? this.#roster.seats
                .filter((seat) => seat.id !== call.seat.id)
                .map((seat) => seat.id)
            : to;
      if (call.seat.role !== "pm" && trigger.on !== "reply") {
        // An older script has the risk officer speak in its sign-off turn,
        // where it has no floor. The message then goes to the chair.
        await callNamed("send_message", {
          to: [this.#roster.chair().id],
          message,
        });
        return;
      }
      if (targets.length === 0) await callNamed("speak", { message });
      for (const target of targets) {
        await callNamed("speak", { message, next: target });
      }
    } else if ("write" in action) {
      await callNamed("bash", writeFile(this.#folders.files, action.write));
    } else if ("writeOwn" in action) {
      await callNamed(
        "bash",
        writeFile(seatPrivateDir(this.#folders, call.seat.id), action.writeOwn),
      );
    } else if ("propose" in action) {
      await callNamed("propose_order", action.propose);
    } else if ("signOff" in action) {
      const { symbol, verdict, note } = action.signOff;
      const order = waitingIn(trigger.text).find(
        (candidate) => candidate.symbol === symbol,
      );
      if (order === undefined) {
        this.#laterSignOffs.push(action.signOff);
        return;
      }
      if (this.#signed.has(order.id)) return;
      this.#signed.add(order.id);
      await callNamed("sign_off", { orderId: order.id, verdict, note });
    } else {
      await callNamed("set_reminder", action.remind);
    }
  }
}

function writeFile(
  dir: string,
  { path: file, text }: { path: string; text: string },
): Record<string, unknown> {
  const target = path.join(dir, file);
  return {
    command: `mkdir -p ${quote(path.dirname(target))} && cat > ${quote(target)}`,
    stdin: text.endsWith("\n") ? text : `${text}\n`,
  };
}

async function callTool(
  tools: readonly SeatTool[],
  seatId: string,
  name: string,
  input: Record<string, unknown>,
): Promise<string> {
  const found = tools.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`${seatId} has no tool ${name}.`);
  const result = await found.handler(input, {});
  const text = result.content
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("");
  if (result.isError === true) {
    throw new Error(`${seatId}'s ${name} failed: ${text.slice(0, 500)}`);
  }
  return text;
}
