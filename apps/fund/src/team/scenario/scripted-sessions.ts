import path from "node:path";
import { z } from "zod";
import {
  CANNOT_BEGIN,
  CALLED_ON_LINE,
  everyoneHeardLine,
  NO_PRIVATE_MESSAGES,
} from "../meeting-rules.ts";
import type { Roster } from "../roster.ts";
import {
  playbookLine,
  signOffRequest,
  signOffResult,
  wrapUpLine,
} from "../run-team-session.ts";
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

/** Something a scripted agent answers, and the text that brought it. */
interface Trigger {
  on: On;
  text: string;
}

/** One thing that a scripted agent does with its tools, and the text of the turn that asked for it. */
interface Step {
  action: ScenarioAction | { end: true };
  trigger: Trigger;
}

/**
 * What a turn's message asks an agent to answer. The reminder that no one
 * has work left and there are no minutes (`wrapUp`) plays the script's
 * `agenda` turn. The opening is the turn that tells the agent to read the
 * playbook (`playbook`).
 */
function triggersIn(
  text: string,
  role: string,
  { wrapUp, playbook }: { wrapUp: string; playbook: string },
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
  if (text.endsWith(wrapUp)) found.push({ on: "wrapUp", text });
  else if (text.includes(playbook)) found.push({ on: "opening", text });
  return found;
}

/** The orders of a sign-off request in `text`: the orders whose id it names. */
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
 * The agents of a past team session, played from a script with no model:
 * each thing an agent's turn asks it to answer takes the next scripted
 * turn of that agent for it, does its actions with the agent's own tools,
 * and says its text. A scripted turn of the PM spans as many turns as its meeting
 * needs: after each of its speeches it ends its turn, and goes on when it
 * is told that everyone has heard; it ends the meeting after the last.
 * The day of a script ends as it did when the team session closed after its
 * minutes turn: an agenda that proposes no order is played together with
 * the minutes turn; after one that proposes orders, the minutes turn plays
 * with the last decision of the risk officer that the script has; and the
 * minutes turn writes what it says to the minutes file when none of its
 * actions writes that file.
 */
export class ScriptedSessions implements AgentSessions {
  readonly #folders: TeamFolders;
  readonly #server: ServerClient;
  readonly #roster: Roster;
  #teamSession: ScenarioTeamSession | undefined;
  #turns: ScenarioTurn[] = [];
  /**
   * Sign-offs of the script for orders not proposed yet: the risk officer
   * is asked about each order as soon as it is proposed, and a script's
   * turn may decide on several.
   */
  #laterSignOffs: SignOff[] = [];
  /** The orders signed in this team session, which a later turn of the script may name again. */
  readonly #signed = new Set<string>();
  /** The agenda proposed orders: the minutes turn waits for the decisions on them. */
  #minutesAfterSignOff = false;
  /** What the PM has not done yet of the scripted turns that it began, and what it says at their end. */
  #pm: { steps: Step[]; say: string } = { steps: [], say: "" };
  /** The PM spoke, and goes on when everyone has heard. */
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
   * The turns of the script that answer `on`. A trigger the script has no
   * turn left for is passed over, but for the reminder to write minutes.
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
    const marks = {
      wrapUp: wrapUpLine(this.#folders.files, teamSession.date),
      playbook: playbookLine(this.#folders.files),
    };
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
    // Only speak is heard at a meeting, so a reply is said with it.
    const replies = trigger.on === "reply" && lastSpeech < 0;
    if (replies) actions.push({ speak: { message: turn.say } });
    preset.say = replies ? "" : turn.say;
    preset.steps.push(...actions.map((action) => ({ action, trigger })));
  }

  /** A speech for each colleague that it calls on. */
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
   * Signs the orders of a sign-off request that a turn played before
   * decided on. True when that covers every order of the request.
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

/** Calls a tool. `denied` when a meeting cannot begin yet, or takes no private messages. */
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
