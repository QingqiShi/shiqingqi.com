import { describe, expect, it } from "vitest";
import { CALLED_ON_LINE, MEETING_ENDED } from "./meeting-rules.ts";
import { runnerEventLines } from "./runner-events.ts";
import { signOffRequest, signOffResult } from "./sign-off-request.ts";
import { DATE } from "./testing/fake-server.ts";
import {
  folders,
  freshTeamEachTest,
  health,
  openTeam,
  server,
  pm,
  risk,
  roster,
  tech,
  type Script,
} from "./testing/open-team.ts";
import { AgentSessionFailure } from "./with-retries.ts";

freshTeamEachTest();

/**
 * Ten times the turns of the longest day. After this many turns no agent
 * answers, so an endless chain of turns that cause more turns gets stuck too.
 */
const MOST_TURNS = 1_500;
const LINES_OF_THE_DAY = 4;
const SEEDS = Array.from({ length: 200 }, (_, seed) => seed);

/** Text that no tool answer may contain, because it tells what a colleague said or did. */
const OF_OTHERS = [
  "[words-",
  "Hands up",
  "No hands",
  CALLED_ON_LINE,
  signOffRequest([]).split("\n\n")[0],
  signOffResult([]).split("\n\n")[0],
];

const nextLoop = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });

/**
 * Returns when `over` is true or when nothing can continue: no agent waits
 * for the event loop and no file is being written. It checks what work
 * remains and not the elapsed time, so a slow machine does not change the
 * result.
 */
async function overOrStuck(over: () => boolean) {
  const canGoOn = () =>
    process
      .getActiveResourcesInfo()
      .some((kind) => kind === "Immediate" || kind.includes("Req"));
  do await nextLoop();
  while (!over() && canGoOn());
}

/** A generator of numbers in [0, 1) that gives the same sequence for the same seed on every run. */
function numbersOf(seed: number): () => number {
  let state = seed + 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

type Call = [name: string, input?: Record<string, unknown>];

/** A day on which every agent makes random moves chosen by `seed`, until it has no moves left. */
async function walk(seed: number) {
  const random = numbersOf(seed);
  const below = (n: number) => Math.floor(random() * n);
  const left = new Map(
    [pm, risk, tech, health].map(({ id }) => [id, id === pm.id ? 60 : 25]),
  );
  const failing = new Map<string, number>();
  const trace: string[] = [];
  const answers: string[] = [];
  const pmPrompts: { prompt: string; at: number }[] = [];
  const endedByPm = new Set<number>();
  let floors = 0;
  let turns = 0;
  let words = 0;
  const hangs = () =>
    new Error(`The day hangs.\n${trace.slice(-40).join("\n")}`);
  const say = (agent: string) => `[words-${agent}-${String((words += 1))}]`;
  const pass = async () => {
    for (let n = below(random() < 0.2 ? 60 : 4); n > 0; n -= 1) {
      await nextLoop();
    }
  };
  const colleague = (but: string) => {
    const others = roster.agents.filter(({ id }) => id !== but);
    return others[below(others.length)]?.id ?? risk.id;
  };

  const move = (agent: string): Call => {
    const message = say(agent);
    if (agent === pm.id) {
      const picked = below(20);
      if (picked < 7) return ["speak", { message }];
      if (picked < 11) return ["speak", { message, next: colleague(agent) }];
      if (picked < 14) return ["speak", { end: true }];
      if (picked < 16) {
        return ["send_private_message", { to: [colleague(agent)], message }];
      }
      if (picked === 16) {
        return [
          "propose_order",
          {
            symbol: "AAPL",
            side: "buy",
            quantity: 1,
            limitPrice: 100,
            validUntil: DATE,
            unfilledPlan: "",
            rationale: "",
          },
        ];
      }
      if (picked === 17 && random() < 0.1 && roster.has(health.id)) {
        return ["dismiss_analyst", { analyst: health.id, reason: "x" }];
      }
      return ["get_orders"];
    }
    const waiting = server.orders.find(({ signedBy }) => signedBy === null);
    if (agent === risk.id && waiting !== undefined && random() < 0.5) {
      return [
        "sign_off",
        { orderId: waiting.id, verdict: "approve", note: "x" },
      ];
    }
    const picked = below(10);
    if (picked < 4) return ["raise_hand"];
    if (picked === 4) return ["lower_hand"];
    if (picked < 8) return ["speak", { message }];
    if (picked === 8) {
      return ["send_private_message", { to: [colleague(agent)], message }];
    }
    return ["get_orders"];
  };

  const script: Script = async (call, callTool) => {
    const { id } = call.agent;
    if (id === pm.id) {
      pmPrompts.push({ prompt: call.prompt, at: server.entries.length });
    }
    trace.push(`== ${id}: ${call.prompt.replaceAll("\n\n", " | ")}`);
    turns += 1;
    if (turns > MOST_TURNS) await new Promise(() => {});
    const fails = failing.get(id) ?? 0;
    if (fails > 0) {
      failing.set(id, fails - 1);
      throw new AgentSessionFailure("no answer", undefined);
    }
    const act = async ([name, input]: Call) => {
      if (input?.next !== undefined) floors += 1;
      const answered = await callTool(name, input);
      trace.push(`${id} ${name} ${JSON.stringify(input ?? {})}: ${answered}`);
      answers.push(answered);
      if (name === "speak" && id !== pm.id && answered === "Said.") {
        expect(call.prompt).toContain(CALLED_ON_LINE);
      }
      if (name === "speak" && answered === MEETING_ENDED) {
        endedByPm.add(
          server.entries.findLast(({ kind }) => kind === "meeting_end")
            ?.position ?? 0,
        );
      }
    };
    for (let n = below(4); n > 0; n -= 1) {
      await pass();
      const moves = left.get(id) ?? 0;
      if (moves <= 0) break;
      left.set(id, moves - 1);
      if (random() < 0.1) {
        await Promise.all([act(move(id)), act(move(id))]);
      } else await act(move(id));
      if (random() < 0.02) {
        failing.set(id, random() < 0.2 ? 2 : 0);
        throw new AgentSessionFailure("no answer", undefined);
      }
    }
    await pass();
    return random() < 0.3 ? "" : say(id);
  };

  const team = await openTeam({
    [pm.id]: script,
    [risk.id]: script,
    [tech.id]: script,
    [health.id]: script,
  });
  const day = async () => {
    for (let line = 0; line < LINES_OF_THE_DAY; line += 1) {
      if (line === 0) team.begin(pm.id, "[opening]");
      else team.give(pm.id, "[more]");
      await team.settle();
    }
  };
  let settled = false;
  await Promise.race([
    day().finally(() => {
      settled = true;
    }),
    overOrStuck(() => settled).then(() => {
      if (!settled) throw hangs();
    }),
  ]).catch((error: unknown) => {
    void team.stop(new Error("the walk failed"));
    throw error;
  });
  return { team, answers, pmPrompts, endedByPm, floors };
}

describe("a day of random moves", () => {
  it.each(SEEDS)(
    "settles with every meeting over, tells an agent about the others only at the start of its turns, and gives the portfolio manager no turn without a cause (seed %i)",
    async (seed) => {
      const { team, answers, pmPrompts, endedByPm, floors } = await walk(seed);
      for (const answered of answers) {
        for (const mark of OF_OTHERS) expect(answered).not.toContain(mark);
      }

      const entries = server.entries;
      const pmUnavailable = team
        .unsolved()
        .some(({ agentId }) => agentId === pm.id);
      let meeting: { hands: Map<string, number> } | undefined;
      for (const { position, agent, kind } of entries) {
        if (kind === "meeting_start") {
          expect(meeting).toBeUndefined();
          expect(entries[position]).toMatchObject({
            agent: pm.id,
            kind: "said",
          });
          meeting = { hands: new Map() };
        } else if (kind === "meeting_end") {
          for (const [raiser, at] of meeting?.hands ?? []) {
            const told = pmPrompts.some(
              (given) =>
                given.at >= at - 1 &&
                given.at < position &&
                new RegExp(`Hands up: .*${roster.nameOf(raiser)}`).test(
                  given.prompt,
                ),
            );
            if (endedByPm.has(position) && roster.has(raiser)) {
              expect(told).toBe(true);
            }
          }
          expect(meeting).toBeDefined();
          meeting = undefined;
        } else if (kind === "said") {
          expect(meeting).toBeDefined();
          meeting?.hands.delete(agent);
        } else if (kind === "hand") meeting?.hands.set(agent, position);
        else if (kind === "hand_down") meeting?.hands.delete(agent);
        else if (
          (kind === "private_message" || kind === "report") &&
          !pmUnavailable
        ) {
          expect(meeting).toBeUndefined();
        }
      }
      if (!pmUnavailable) expect(meeting).toBeUndefined();

      const events = runnerEventLines(folders, DATE);
      const count = (holds: (line: string) => boolean) =>
        events.filter(holds).length;
      const of = (event: string, more = "") =>
        count(
          (line) => line.includes(`"event":"${event}"`) && line.includes(more),
        );
      const pmTurns = of("turn_start", `"agent":"${pm.id}"`);
      const causes =
        LINES_OF_THE_DAY +
        entries.filter(
          ({ agent, kind, toAgents }) =>
            kind === "hand" ||
            kind === "said" ||
            (agent !== pm.id &&
              (kind === "private_message" || kind === "report") &&
              toAgents.includes(pm.id)),
        ).length +
        floors +
        of("order", '"proposed"') +
        of("order", '"approved"') +
        of("agent_unavailable");
      expect(pmTurns).toBeLessThanOrEqual(causes);
    },
  );
});
