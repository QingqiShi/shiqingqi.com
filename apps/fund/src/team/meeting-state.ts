import { tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { EMPTY_BODY } from "#src/fund/message-log/empty-body.ts";
import { addressProblem, noLongerWithFund } from "./address-problem.ts";
import { answer, type ToolAnswer } from "./answer.ts";
import {
  cannotBegin,
  cannotEnd,
  PM_NO_PRIVATE_MESSAGES,
  couldNotSpeak,
  didNotSpeak,
  END_ALONE,
  handsLine,
  everyoneHeardLine,
  MEETING_ENDED,
  NO_MEETING,
  NO_PRIVATE_MESSAGES,
  NOT_CALLED_ON,
  notSpokenYet,
  NOTHING_TO_SAY,
} from "./meeting-rules.ts";
import { colleagueLine, type TeamAgent } from "./roster.ts";
import type {
  CalledOn,
  Hand,
  Meeting,
  MeetingStateHost,
  AgentTool,
  Turn,
} from "./types.ts";

/**
 * The meeting state: whom the PM called on and whose hands are up. A
 * meeting begins when the PM speaks, spans as many of its turns as it
 * takes, and ends when the PM ends it. Only the PM and the colleague it
 * calls on speak, and no one sends a private message.
 */
export class MeetingState {
  readonly #host: MeetingStateHost;
  /**
   * The meeting that is on. It begins and ends as its first speech and its
   * end are queued for the message log, so that it agrees with the order of
   * the message log.
   */
  #meeting: Meeting | undefined;
  #calledOn: CalledOn | undefined;

  constructor(host: MeetingStateHost) {
    this.#host = host;
  }

  get meetingOn(): boolean {
    return this.#meeting !== undefined;
  }

  get anyoneCalledOn(): boolean {
    return this.#calledOn !== undefined;
  }

  /** True when a hand is up that the PM was not told of at the start of a turn. */
  get untoldHand(): boolean {
    return (
      this.#meeting?.hands.some((hand) => hand.toldIn === undefined) ?? false
    );
  }

  /** Why the agent cannot send a private message now; undefined when it can. */
  privateMessageProblem(agent: TeamAgent): string | undefined {
    if (!this.meetingOn) return undefined;
    return agent.role === "pm" ? PM_NO_PRIVATE_MESSAGES : NO_PRIVATE_MESSAGES;
  }

  /**
   * The agent session of the PM's turn has ended well, and its note is
   * queued for the message log next. The meeting ends here when everyone
   * had heard everything, the PM did not speak and nothing is left that
   * would deny its end, so that a meeting always ends, and in a runner
   * process for one agent's turn (`soloTurn`), where no colleague can take
   * a turn.
   */
  async pmDone(turn: Turn): Promise<void> {
    if (!this.meetingOn) return;
    const over =
      turn.everyoneHeard && !turn.spoke && this.#endProblem() === undefined;
    if (!this.#host.alone() && !over) return;
    this.#host.log(`   the meeting ends: no one has more to say`);
    this.#host.addPendingNotice(this.#pm().id, "meetingEnded");
    await this.#end();
  }

  /** The PM became unavailable or the runner process stopped: the meeting, if one is on, ends where it was. */
  cut(): void {
    if (this.meetingOn) this.#over(true);
  }

  #calledOnOf(agentId: string): CalledOn | undefined {
    return this.#calledOn?.agent === agentId ? this.#calledOn : undefined;
  }

  /** True when the PM called on the agent and the call was not delivered to it yet. */
  calledOnWaits(agentId: string): boolean {
    const calledOn = this.#calledOnOf(agentId);
    return calledOn !== undefined && calledOn.deliveredIn === undefined;
  }

  /** For the PM's turn: whom it called on who has not spoken, so that a hand that goes up meanwhile does not read as if no one were called on. */
  holderLine(turn: Turn): string | undefined {
    if (this.#calledOn === undefined || turn.agent.role !== "pm")
      return undefined;
    return notSpokenYet(this.#host.roster.nameOf(this.#calledOn.agent));
  }

  calledOnDelivered(turn: Turn): void {
    if (this.#calledOn?.agent !== turn.agent.id) return;
    this.#calledOn.deliveredIn = turn;
    this.#host.event("called_on", turn.agent.id, { delivered: true });
  }

  /**
   * For an agent that was not told yet how the meeting works, with what is
   * delivered to it now of the meeting: the speech at `positions`, the
   * PM's call on it. `before` is the first of that speech, undefined when
   * there is only the call. It counts as delivered only with `take`.
   */
  rulesFor(
    agentId: string,
    positions: readonly number[],
    calledOn: boolean,
  ): { before: number | undefined; take: (turn: Turn) => void } | undefined {
    const meeting = this.#meeting;
    if (
      meeting === undefined ||
      agentId === this.#pm().id ||
      meeting.told.has(agentId)
    ) {
      return undefined;
    }
    const from = meeting.from ?? Number.POSITIVE_INFINITY;
    const before = positions.find((position) => position >= from);
    if (before === undefined && !calledOn) return undefined;
    return {
      before,
      take: (turn) => {
        meeting.told.set(agentId, turn);
      },
    };
  }

  /** What the turn is told of the hands up; the PM counts as told with `take`. */
  handsFor(turn: Turn): { line: string; take: () => void } | undefined {
    const hands = this.#meeting?.hands;
    if (hands === undefined) return undefined;
    const names = hands.map(({ agent }) => this.#host.roster.nameOf(agent));
    if (!turn.everyoneHeard && names.length === 0) return undefined;
    return {
      line: turn.everyoneHeard ? everyoneHeardLine(names) : handsLine(names),
      take: () => {
        if (turn.agent.role !== "pm") return;
        for (const hand of hands) hand.toldIn ??= turn;
      },
    };
  }

  /** The turn failed: its agent is told again of the PM's call on it and of the hands, and how the meeting works, when this turn delivered them. */
  giveBack(turn: Turn): void {
    if (this.#calledOn?.deliveredIn === turn)
      this.#calledOn.deliveredIn = undefined;
    const meeting = this.#meeting;
    if (meeting === undefined) return;
    for (const hand of meeting.hands) {
      if (hand.toldIn === turn) hand.toldIn = undefined;
    }
    if (meeting.told.get(turn.agent.id) === turn) {
      meeting.told.delete(turn.agent.id);
    }
  }

  /** A turn ended that was delivered the PM's call: if its agent is still called on, it did not speak. */
  calledOnUnused(turn: Turn): void {
    if (this.#calledOn?.deliveredIn !== turn) return;
    this.#calledOnReturns(turn.agent.id, didNotSpeak(turn.agent));
  }

  /** The agent became unavailable: if the PM called on it, that call ends and the PM is told. */
  agentUnavailable(agent: TeamAgent): void {
    this.#calledOnReturns(agent.id, couldNotSpeak(agent));
  }

  /** The agent was dismissed: its hand drops, and if the PM called on it, that call ends and the PM is told. */
  left(agent: Pick<TeamAgent, "id" | "name">): void {
    this.#dropHand(agent.id);
    this.#calledOnReturns(agent.id, noLongerWithFund(agent));
  }

  #calledOnReturns(agentId: string, line: string): void {
    if (this.#calledOn?.agent !== agentId) return;
    this.#calledOn = undefined;
    this.#host.log(`   ${agentId} was called on and did not speak`);
    this.#host.event("called_on_unused", agentId);
    this.#host.tellPm(line);
  }

  /** The PM calls on `next`, whoever it called on before; an agent called on again stays called on as it was. */
  #callOn(next: TeamAgent): void {
    const host = this.#host;
    const holder = this.#calledOn?.agent;
    if (holder === next.id) return;
    this.#calledOn = undefined;
    const gone = !host.roster.has(next.id);
    if (gone || host.unavailable(next.id)) {
      if (holder !== undefined) host.event("called_on_unused", holder);
      host.tellPm(gone ? noLongerWithFund(next) : couldNotSpeak(next));
      return;
    }
    this.#calledOn = { agent: next.id };
    host.event("called_on", next.id, { given: true });
  }

  #dropHand(agentId: string): void {
    const meeting = this.#meeting;
    if (meeting === undefined) return;
    meeting.hands = meeting.hands.filter((hand) => hand.agent !== agentId);
  }

  #handUp(agentId: string): Hand | undefined {
    return this.#meeting?.hands.find((hand) => hand.agent === agentId);
  }

  /** The meeting is over: hands drop, no one is called on, private messages work again, and the others are told with their next thing. */
  #over(cut: boolean): void {
    this.#calledOn = undefined;
    this.#meeting = undefined;
    const pm = this.#pm();
    for (const agent of this.#host.roster.agents) {
      if (agent.id !== pm.id)
        this.#host.addPendingNotice(agent.id, "meetingEnded");
    }
    this.#host.event("meeting_end", pm.id, { cut });
  }

  async #end(): Promise<void> {
    this.#over(false);
    await this.#host.say(
      this.#pm().id,
      "meeting_end",
      EMPTY_BODY.meeting_end,
      {},
    );
  }

  #pm(): TeamAgent {
    return this.#host.roster.pm();
  }

  #toTable(agentId: string): { toAgents: string[]; toEveryone: true } {
    return {
      toAgents: this.#host.roster.agents
        .filter((other) => other.id !== agentId)
        .map((other) => other.id),
      toEveryone: true,
    };
  }

  /** Why the PM cannot begin a meeting now: a colleague is busy, or its report was not read. */
  #beginProblem(): string | undefined {
    const host = this.#host;
    if (host.alone()) return undefined;
    const busy = host.busy();
    const unread = host.unreadReports();
    if (busy.length + unread.length === 0) return undefined;
    const { nameOf } = host.roster;
    return cannotBegin(busy.map(nameOf), unread.map(nameOf));
  }

  /** Why the PM cannot end the meeting now: someone is not done with it, or the PM was not told of something. */
  #endProblem(): string | undefined {
    const host = this.#host;
    if (host.alone()) return undefined;
    const unfinished = host.unfinished();
    const untold = this.untoldHand || host.pmWaits();
    if (unfinished.length === 0 && !untold) return undefined;
    return cannotEnd(unfinished.map(host.roster.nameOf), untold);
  }

  async #pmSpeaks(
    pm: TeamAgent,
    message: string,
    next: TeamAgent | undefined,
  ): Promise<ToolAnswer> {
    const host = this.#host;
    const problem = this.meetingOn ? undefined : this.#beginProblem();
    if (problem !== undefined) {
      host.log(`   ${pm.id} cannot begin a meeting yet`);
      return answer(problem, true);
    }
    const queued: Promise<void>[] = [];
    if (this.#meeting === undefined) {
      this.#meeting = { hands: [], from: undefined, told: new Map() };
      host.event("meeting_start", pm.id);
      queued.push(
        host.say(pm.id, "meeting_start", EMPTY_BODY.meeting_start, {}),
      );
    }
    const meeting = this.#meeting;
    const turn = host.current(pm.id);
    if (turn !== undefined) turn.spoke = true;
    host.log(
      `   ${pm.id} speaks${next === undefined ? "" : ` and calls on ${next.id}`}`,
    );
    queued.push(
      host.say(pm.id, "said", message, this.#toTable(pm.id), ({ position }) => {
        meeting.from ??= position;
        if (next === undefined || host.alone()) return;
        if (this.#meeting === meeting) this.#callOn(next);
      }),
    );
    await Promise.all(queued);
    return answer("Said.");
  }

  async #pmEnds(pm: TeamAgent): Promise<ToolAnswer> {
    if (!this.meetingOn) return answer(NO_MEETING, true);
    const problem = this.#endProblem();
    if (problem !== undefined) {
      this.#host.log(`   ${pm.id} cannot end the meeting yet`);
      return answer(problem, true);
    }
    this.#host.log(`   ${pm.id} ends the meeting`);
    await this.#end();
    return answer(MEETING_ENDED);
  }

  speak(agent: TeamAgent): AgentTool {
    return tool(
      "speak",
      "Speaks once to the whole team at a meeting, when the portfolio manager has called on you. Everyone hears what you say at the start of their next turn. To speak again, wait until the portfolio manager calls on you again. At a meeting, only what you say through this tool is heard.",
      { message: z.string().min(1) },
      async ({ message }) => {
        const deliveredIn = this.#calledOnOf(agent.id)?.deliveredIn;
        if (
          deliveredIn === undefined ||
          deliveredIn !== this.#host.current(agent.id)
        ) {
          this.#host.log(
            `   ${agent.id} tries to speak without being called on`,
          );
          return answer(NOT_CALLED_ON, true);
        }
        this.#calledOn = undefined;
        this.#dropHand(agent.id);
        this.#host.log(`   ${agent.id} speaks`);
        await this.#host.say(
          agent.id,
          "said",
          message,
          this.#toTable(agent.id),
        );
        return answer("Said.");
      },
    );
  }

  pmSpeak(pm: TeamAgent, others: readonly TeamAgent[]): AgentTool {
    return tool(
      "speak",
      `Addresses the whole team: this is how you hold a meeting. Your first message begins it, only when no colleague is busy and you have received their reports; a denial names who it waits for. Everyone hears what you say at the start of their next turn, and a colleague who wants to speak raises a hand. To call on a colleague, put their id in next: only they can speak, once, and a later next calls on someone else in place of a colleague who has not spoken yet. The result comes at once and says nothing of the others: end your turn to hear them. Your next turn starts when a hand goes up, when the colleague you called on has spoken or has not, or when everyone has heard what was said. The meeting goes on over your turns. Private messages are denied while it is on. You end it with end: true and nothing else; that is denied while a colleague is still listening or busy, or there is something that you have not been told of. The meeting also ends when you are told that everyone has heard what was said and end that turn without speaking. At a meeting, only what you say through this tool is heard; nothing else you write is shown to anyone. Your colleagues: ${others.map(colleagueLine).join("; ")}.`,
      {
        message: z.string().min(1).optional(),
        next: z.string().min(1).optional(),
        end: z.boolean().optional(),
      },
      async ({ message, next, end = false }) => {
        if (end) {
          if (message !== undefined || next !== undefined) {
            return answer(END_ALONE, true);
          }
          return this.#pmEnds(pm);
        }
        if (message === undefined) return answer(NOTHING_TO_SAY, true);
        const roster = this.#host.roster;
        const problem =
          next === undefined
            ? undefined
            : addressProblem(roster, pm.id, [next]);
        if (problem !== undefined) return answer(problem, true);
        return this.#pmSpeaks(
          pm,
          message,
          next === undefined ? undefined : roster.find(next),
        );
      },
    );
  }

  raiseHand(agent: TeamAgent): AgentTool {
    return tool(
      "raise_hand",
      "Raises your hand at a meeting to show that you want to speak. Everyone sees it, and the portfolio manager decides whom to call on. Your hand stays up until you have spoken or you lower it.",
      {},
      async () => {
        const meeting = this.#meeting;
        // A turn that runs on after its agent was dismissed is at no meeting.
        if (meeting === undefined || !this.#host.roster.has(agent.id)) {
          return answer(NO_MEETING, true);
        }
        if (this.#handUp(agent.id)) return answer("Your hand is up.");
        this.#host.log(`   ${agent.id} raises a hand`);
        meeting.hands = [...meeting.hands, { agent: agent.id }];
        await this.#host.say(agent.id, "hand", EMPTY_BODY.hand, {});
        return answer("Raised.");
      },
    );
  }

  lowerHand(agent: TeamAgent): AgentTool {
    return tool("lower_hand", "Lowers your hand.", {}, async () => {
      if (!this.meetingOn) return answer(NO_MEETING, true);
      if (!this.#handUp(agent.id)) return answer("Your hand is not up.");
      this.#host.log(`   ${agent.id} lowers a hand`);
      this.#dropHand(agent.id);
      await this.#host.say(agent.id, "hand_down", EMPTY_BODY.hand_down, {});
      return answer("Lowered.");
    });
  }
}
