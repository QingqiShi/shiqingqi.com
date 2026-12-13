import path from "node:path";
import { NO_IDEAL_PORTFOLIO } from "../finish-day.ts";
import { SESSION_WORK } from "../load-opening-facts.ts";
import { agentPrivateDir, type TeamFolders } from "../team-folders.ts";
import type { AgentSessions, AgentSessionCall } from "../team.ts";
import type {
  ScenarioAction,
  ScenarioTeamSession,
  ScenarioTurn,
} from "./load-scenario.ts";

const quote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;

const firstId = (text: string) =>
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.exec(
    text,
  )?.[0];

/**
 * Plays the portfolio manager of a past team session from a script, with
 * no model. Its turn on the session's opening plays the script's `opening`
 * turns. Its turn on the line that says the session has no ideal portfolio
 * plays every other turn of the script, in order. The PM writes, at the end
 * of each turn, the text of the turns it played. When no action writes the
 * minutes file, the `minutes` turn writes its text there.
 *
 * Scripts of the former team also hold turns of the risk officer and the
 * analysts. Of those, only the actions on the team's files, the reminders
 * and the sign-offs are played, by the PM: a veto cancels the order it names.
 * Speeches are skipped, because the team has no meetings.
 */
export class ScriptedSessions implements AgentSessions {
  readonly #folders: TeamFolders;
  #teamSession: ScenarioTeamSession | undefined;
  #turns: ScenarioTurn[] = [];
  /** The id of the open order of each symbol placed in this team session. */
  readonly #placed = new Map<string, string>();

  constructor(folders: TeamFolders) {
    this.#folders = folders;
  }

  /** Sets the script of the next team session. */
  play(teamSession: ScenarioTeamSession): void {
    this.#teamSession = teamSession;
    this.#turns = [...teamSession.turns];
    this.#placed.clear();
  }

  /** Throws when a scripted turn of the team session was not played. */
  checkDone(): void {
    if (this.#turns.length > 0) {
      throw new Error(
        `The team session of ${this.#teamSession?.date ?? "?"} ended with turns not played: ${this.#turns.map((turn) => `${turn.agent} (${turn.on})`).join(", ")}.`,
      );
    }
  }

  stop(): void {
    this.#turns = [];
  }

  async run(call: AgentSessionCall): Promise<string> {
    const teamSession = this.#teamSession;
    if (teamSession === undefined) {
      throw new Error("No script is set: call play first.");
    }
    if (call.agent.role !== "pm") {
      throw new Error(`The script has no turn for ${call.agent.id}.`);
    }
    const pmId = call.agent.id;
    let turns: ScenarioTurn[] = [];
    if (call.prompt.includes(NO_IDEAL_PORTFOLIO)) {
      turns = this.#turns;
      this.#turns = [];
    } else if (call.prompt.includes(SESSION_WORK)) {
      turns = this.#turns.filter(
        (turn) => turn.agent === pmId && turn.on === "opening",
      );
      this.#turns = this.#turns.filter((turn) => !turns.includes(turn));
    }
    const said: string[] = [];
    for (const turn of turns) {
      const own = turn.agent === pmId;
      for (const action of withMinutes(turn, teamSession.date)) {
        if (own || playedForOthers(action)) await this.#act(call, action);
      }
      if (own) said.push(turn.say);
    }
    return said.join("\n\n");
  }

  async #act(call: AgentSessionCall, action: ScenarioAction): Promise<void> {
    const callNamed = (name: string, input: Record<string, unknown>) =>
      callTool(call, name, input);
    if ("speak" in action) return;
    if ("write" in action) {
      await callNamed("bash", writeFile(this.#folders.files, action.write));
    } else if ("writeOwn" in action) {
      await callNamed(
        "bash",
        writeFile(
          agentPrivateDir(this.#folders, call.agent.id),
          action.writeOwn,
        ),
      );
    } else if ("case" in action) {
      await callNamed("write_case", action.case);
    } else if ("place" in action || "propose" in action) {
      const order = "place" in action ? action.place : action.propose;
      const id = firstId(await callNamed("place_order", order));
      if (id !== undefined) this.#placed.set(order.symbol, id);
    } else if ("signOff" in action) {
      const { symbol, verdict, note } = action.signOff;
      const orderId = this.#placed.get(symbol);
      if (verdict === "veto" && orderId !== undefined) {
        await callNamed("cancel_order", { orderId, reason: note });
      }
    } else {
      const { agent: _agent, ...remind } = action.remind;
      await callNamed("set_reminder", remind);
    }
  }
}

/** The turn's actions, with the write of the minutes file that a `minutes` turn with none of its own adds. */
function withMinutes(turn: ScenarioTurn, date: string): ScenarioAction[] {
  const minutesFile = `minutes/${date}.md`;
  if (
    turn.on !== "minutes" ||
    turn.actions.some(
      (action) => "write" in action && action.write.path === minutesFile,
    )
  ) {
    return turn.actions;
  }
  return [...turn.actions, { write: { path: minutesFile, text: turn.say } }];
}

/** True for an action of another agent of the former team that the PM plays. */
function playedForOthers(action: ScenarioAction): boolean {
  return "write" in action || "remind" in action || "signOff" in action;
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

/** Calls a tool and returns its answer. Throws when the tool refuses. */
async function callTool(
  { agent, tools }: AgentSessionCall,
  name: string,
  input: Record<string, unknown>,
): Promise<string> {
  const found = tools.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`${agent.id} has no tool ${name}.`);
  const result = await found.handler(input, {});
  const text = result.content
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("");
  if (result.isError === true) {
    throw new Error(
      `${agent.id}'s ${name} failed: ${text.slice(0, 500)}${name === "place_order" ? " A buy now needs a current case that says own, with a bear case for a new holding: add a `case` action before it in the scenario." : ""}`,
    );
  }
  return text;
}
