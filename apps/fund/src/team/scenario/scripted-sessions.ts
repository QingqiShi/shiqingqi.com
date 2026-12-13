import path from "node:path";
import { z } from "zod";
import { NO_IDEAL_PORTFOLIO } from "../finish-day.ts";
import { SESSION_WORK } from "../load-opening-facts.ts";
import {
  CANNOT_BEGIN,
  CALLED_ON_LINE,
  everyoneHeardLine,
  NO_PRIVATE_MESSAGES,
} from "../meeting-rules.ts";
import type { Roster } from "../roster.ts";
import { signOffRequest, signOffResult } from "../run-team-session.ts";
import type { ServerClient } from "../server-client.ts";
import { agentPrivateDir, type TeamFolders } from "../team-folders.ts";
import type { AgentSessions, AgentSessionCall } from "../team.ts";
import type {
  ScenarioAction,
  ScenarioTeamSession,
  ScenarioTurn,
} from "./load-scenario.ts";

const firstParagraph = (text: string) => text.split("\n\n")[0];
const SIGN_OFF = firstParagraph(signOffRequest([]));
const SIGN_OFF_RESULT = firstParagraph(signOffResult([]));
const ordersSchema = z.object({
  orders: z.array(z.object({ id: z.string(), symbol: z.string() }).loose()),
});

const EVERYONE_HEARD = everyoneHeardLine([]);

const quote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;

type On = ScenarioTurn["on"] | "wrapUp";

type SpeakAction = Extract<ScenarioAction, { speak: unknown }>;

type Outcome = "done" | "denied";

type SignOff = Extract<ScenarioAction, { signOff: unknown }>["signOff"];

/** A kind of turn that a scripted agent answers (`on`), with the text of the message that brought it. */
interface Trigger {
  on: On;
  text: string;
}

/** One action that a scripted agent takes with its tools, with the trigger of the turn that asked for it. */
interface Step {
  action: ScenarioAction | { end: true };
  trigger: Trigger;
}

/**
 * The triggers in the text of a turn's message: the things it asks the agent
 * to answer. `wrapUp` is the line that tells the PM, when no one has work
 * left, that the session has no ideal portfolio. It plays the script's
 * `agenda` turn. `opening` is the paragraph on the session's work, which
 * marks the PM's opening turn.
 */
function triggersIn(
  text: string,
  role: string,
  { wrapUp, opening }: { wrapUp: string; opening: string },
): Trigger[] {
  const found: Trigger[] = [];
  if (role === "risk" && text.includes(SIGN_OFF)) {
    found.push({ on: "signOff", text });
  }
  if (role !== "pm") {
    if (text.includes(CALLED_ON_LINE)) found.push({ on: "reply", text });
    return found;
  }
  if (text.includes(SIGN_OFF_RESULT)) found.push({ on: "afterSignOff", text });
  if (text.includes(wrapUp)) found.push({ on: "wrapUp", text });
  else if (text.includes(opening)) found.push({ on: "opening", text });
  return found;
}

/** The orders that the sign-off request in `text` names by id. */
async function waitingIn(
  server: ServerClient,
  agentId: string,
  text: string,
): Promise<{ id: string; symbol: string }[]> {
  const { orders } = ordersSchema.parse(
    await server.must("get_orders", {}, agentId),
  );
  return orders.filter((order) => text.includes(order.id));
}

/**
 * Plays the agents of a past team session from a script, with no model.
 * When an agent's turn message asks it to answer something, the agent takes
 * its next scripted turn for that, runs the turn's actions with its own
 * tools, and says the turn's text.
 *
 * A scripted turn of the PM can span several turns. After each speech the
 * PM ends its turn, and it goes on when it is told that everyone has heard.
 * After the last speech it ends the meeting.
 *
 * When the agenda proposes no order, the agenda turn and the minutes turn
 * play together. When it proposes orders, the minutes turn plays together
 * with the last scripted decision of the risk officer. When none of the
 * minutes turn's actions writes the minutes file, the turn writes its text
 * there.
 */
export class ScriptedSessions implements AgentSessions {
  readonly #folders: TeamFolders;
  readonly #server: ServerClient;
  readonly #roster: Roster;
  #teamSession: ScenarioTeamSession | undefined;
  #turns: ScenarioTurn[] = [];
  /**
   * Scripted sign-offs for orders that are not proposed yet. The risk
   * officer is asked about each order as soon as it is proposed, and one
   * scripted turn may decide on several orders.
   */
  #laterSignOffs: SignOff[] = [];
  /** The orders signed off in this team session. A later scripted turn may name them again, and they are skipped. */
  readonly #signed = new Set<string>();
  /** Set when the agenda proposed orders, so that the minutes turn waits for the decisions on them. */
  #minutesAfterSignOff = false;
  /** The steps of the scripted turns that the PM began and has not done yet, and the text it says when they end. */
  #pm: { steps: Step[]; say: string } = { steps: [], say: "" };
  /** The PM has spoken. It goes on when it is told that everyone has heard. */
  #spoke = false;

  constructor(folders: TeamFolders, roster: Roster, server: ServerClient) {
    this.#folders = folders;
    this.#server = server;
    this.#roster = roster;
  }

  /** Sets the script of the next team session. */
  play(teamSession: ScenarioTeamSession): void {
    this.#teamSession = teamSession;
    this.#turns = [...teamSession.turns];
    this.#laterSignOffs = [];
    this.#signed.clear();
    this.#minutesAfterSignOff = false;
    this.#pm = { steps: [], say: "" };
    this.#spoke = false;
  }

  /** Throws when a scripted turn of the team session was not played. */
  checkDone(): void {
    const left = [
      ...this.#turns.map((turn) => `${turn.agent} (${turn.on})`),
      ...this.#laterSignOffs.map((later) => `the sign-off of ${later.symbol}`),
      ...this.#pm.steps.map(
        ({ action }) => `the portfolio manager's ${Object.keys(action).join()}`,
      ),
    ];
    if (left.length > 0) {
      throw new Error(
        `The team session of ${this.#teamSession?.date ?? "?"} ended with turns not played: ${left.join(", ")}.`,
      );
    }
  }

  stop(): void {
    this.#turns = [];
    this.#laterSignOffs = [];
    this.#pm = { steps: [], say: "" };
  }

  #take(agentId: string, on: ScenarioTurn["on"]): ScenarioTurn | undefined {
    const index = this.#turns.findIndex(
      (turn) => turn.agent === agentId && turn.on === on,
    );
    return index < 0 ? undefined : this.#turns.splice(index, 1)[0];
  }

  /**
   * The scripted turns that answer the trigger `on`. When the script has no
   * turn left for a trigger, the trigger is skipped. The `wrapUp` reminder
   * is the exception: it throws.
   */
  #turnsFor(agentId: string, on: On, date: string): ScenarioTurn[] {
    const turns: ScenarioTurn[] = [];
    if (on === "wrapUp") {
      const agenda = this.#take(agentId, "agenda");
      if (agenda !== undefined) turns.push(agenda);
      if (agenda?.actions.some((a) => "propose" in a) === true) {
        this.#minutesAfterSignOff = true;
      } else {
        const minutes = this.#take(agentId, "minutes");
        if (minutes !== undefined) turns.push(minutes);
      }
      if (turns.length === 0) {
        throw new Error(
          `The script of ${date} has no agenda or minutes turn left for ${agentId}.`,
        );
      }
      return turns;
    }
    const turn = this.#take(agentId, on);
    if (turn !== undefined) turns.push(turn);
    const decided =
      this.#laterSignOffs.length === 0 &&
      !this.#turns.some(
        (left) =>
          left.on === "signOff" ||
          (left.agent === agentId && left.on === "afterSignOff"),
      );
    if (on === "afterSignOff" && this.#minutesAfterSignOff && decided) {
      this.#minutesAfterSignOff = false;
      const minutes = this.#take(agentId, "minutes");
      if (minutes !== undefined) turns.push(minutes);
    }
    return turns;
  }

  async run(call: AgentSessionCall): Promise<string> {
    const teamSession = this.#teamSession;
    if (teamSession === undefined) {
      throw new Error("No script is set: call play first.");
    }
    const marks = { wrapUp: NO_IDEAL_PORTFOLIO, opening: SESSION_WORK };
    const pm = call.agent.role === "pm";
    const preset = pm ? this.#pm : { steps: [], say: "" };
    for (const trigger of triggersIn(call.prompt, call.agent.role, marks)) {
      if (trigger.on === "signOff" && (await this.#signLater(call, trigger))) {
        continue;
      }
      for (const turn of this.#turnsFor(
        call.agent.id,
        trigger.on,
        teamSession.date,
      )) {
        this.#preset(preset, turn, trigger, pm, teamSession.date);
      }
    }
    if (!pm) {
      for (const step of preset.steps) await this.#act(call, step);
      return preset.say;
    }
    if (this.#spoke && !call.prompt.includes(EVERYONE_HEARD)) return "";
    this.#spoke = false;
    while (preset.steps.length > 0) {
      const [step] = preset.steps;
      if ((await this.#act(call, step)) === "denied") return "";
      preset.steps.shift();
      if ("speak" in step.action) {
        this.#spoke = true;
        return "";
      }
    }
    const { say } = preset;
    preset.say = "";
    return say;
  }

  /** Adds the actions of a scripted turn, and its text, to what its agent is to do. */
  #preset(
    preset: { steps: Step[]; say: string },
    turn: ScenarioTurn,
    trigger: Trigger,
    pm: boolean,
    date: string,
  ): void {
    const actions = turn.actions.flatMap((action): Step["action"][] =>
      "speak" in action ? this.#speeches(turn.agent, action) : [action],
    );
    const lastSpeech = actions.findLastIndex((action) => "speak" in action);
    if (pm && lastSpeech >= 0) {
      actions.splice(lastSpeech + 1, 0, { end: true });
    }
    const minutesFile = `minutes/${date}.md`;
    if (
      turn.on === "minutes" &&
      !actions.some(
        (action) => "write" in action && action.write.path === minutesFile,
      )
    ) {
      actions.push({ write: { path: minutesFile, text: turn.say } });
    }
    // A reply is said with `speak`, because only `speak` is heard at a meeting.
    const replies = trigger.on === "reply" && lastSpeech < 0;
    if (replies) actions.push({ speak: { message: turn.say } });
    preset.say = replies ? "" : turn.say;
    preset.steps.push(...actions.map((action) => ({ action, trigger })));
  }

  /** One speech for each colleague that the `speak` action calls on. */
  #speeches(agentId: string, { speak }: SpeakAction): SpeakAction[] {
    const { message, next, to = [] } = speak;
    const targets =
      next !== undefined
        ? [next]
        : to.includes("everyone")
          ? this.#roster.agents
              .filter((agent) => agent.id !== agentId)
              .map((agent) => agent.id)
          : to;
    if (targets.length === 0) return [{ speak: { message } }];
    return targets.map((target) => ({ speak: { message, next: target } }));
  }

  /**
   * Signs the orders in a sign-off request that an earlier scripted turn
   * already decided on. True when that covers every order in the request.
   */
  async #signLater(
    call: AgentSessionCall,
    { text }: Trigger,
  ): Promise<boolean> {
    const waiting = await waitingIn(this.#server, call.agent.id, text);
    let covered = 0;
    for (const order of waiting) {
      const later = this.#laterSignOffs.find(
        (candidate) => candidate.symbol === order.symbol,
      );
      if (later === undefined) continue;
      this.#laterSignOffs = this.#laterSignOffs.filter((x) => x !== later);
      this.#signed.add(order.id);
      const { verdict, note } = later;
      await callTool(call, "sign_off", { orderId: order.id, verdict, note });
      covered += 1;
    }
    return waiting.length > 0 && covered === waiting.length;
  }

  async #act(
    call: AgentSessionCall,
    { action, trigger }: Step,
  ): Promise<Outcome> {
    const callNamed = (name: string, input: Record<string, unknown>) =>
      callTool(call, name, input);
    if ("end" in action) {
      await callNamed("speak", { end: true });
    } else if ("speak" in action) {
      const { message, next } = action.speak;
      if (call.agent.role === "pm") {
        return callNamed("speak", { message, next });
      }
      if (trigger.on === "reply") await callNamed("speak", { message });
      else {
        // An older script has the risk officer speak in its sign-off turn,
        // where the PM has not called on it. The words then go to the PM as a
        // private message.
        await callNamed("send_private_message", {
          to: [this.#roster.pm().id],
          message,
        });
      }
    } else if ("write" in action) {
      await callNamed("bash", writeFile(this.#folders.files, action.write));
    } else if ("writeOwn" in action) {
      await callNamed(
        "bash",
        writeFile(
          agentPrivateDir(this.#folders, call.agent.id),
          action.writeOwn,
        ),
      );
    } else if ("propose" in action) {
      await callNamed("propose_order", action.propose);
    } else if ("signOff" in action) {
      const { symbol, verdict, note } = action.signOff;
      const order = (
        await waitingIn(this.#server, call.agent.id, trigger.text)
      ).find((candidate) => candidate.symbol === symbol);
      if (order === undefined) {
        this.#laterSignOffs.push(action.signOff);
        return "done";
      }
      if (this.#signed.has(order.id)) return "done";
      this.#signed.add(order.id);
      await callNamed("sign_off", { orderId: order.id, verdict, note });
    } else {
      await callNamed("set_reminder", action.remind);
    }
    return "done";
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

/** Calls a tool. Returns `denied` when the meeting cannot begin yet, or when a meeting is on and private messages are denied. */
async function callTool(
  { agent, tools }: AgentSessionCall,
  name: string,
  input: Record<string, unknown>,
): Promise<Outcome> {
  const found = tools.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`${agent.id} has no tool ${name}.`);
  const result = await found.handler(input, {});
  if (result.isError !== true) return "done";
  const text = result.content
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("");
  if (text.startsWith(CANNOT_BEGIN) || text === NO_PRIVATE_MESSAGES) {
    return "denied";
  }
  throw new Error(`${agent.id}'s ${name} failed: ${text.slice(0, 500)}`);
}
