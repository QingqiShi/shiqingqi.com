import { describe, expect, it } from "vitest";
import { FLOOR_LINE, MEETING_ENDED } from "./meeting-rules.ts";
import { signOffRequest, signOffResult } from "./sign-off-request.ts";
import { DATE } from "./testing/fake-platform.ts";
import {
  folders,
  freshTeamEachTest,
  health,
  openTeam,
  platform,
  pm,
  risk,
  roster,
  tech,
  type Script,
} from "./testing/open-team.ts";
import { timelineLines } from "./timeline.ts";
import { SessionFailure } from "./with-retries.ts";

freshTeamEachTest();

/**
 * Ten times the turns of the longest day. After it no seat answers, so turns that
 * cause turns without end are stuck too.
 */
const MOST_TURNS = 1_500;
const LINES_OF_THE_DAY = 4;
const SEEDS = Array.from({ length: 200 }, (_, seed) => seed);

/** What no tool answer may hold: what a colleague said or did. */
const OF_OTHERS = [
  "[words-",
  "Hands up",
  "No hands",
  FLOOR_LINE,
  signOffRequest([]).split("\n\n")[0],
  signOffResult([]).split("\n\n")[0],
];

const nextLoop = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });

/**
 * Comes back when `over` is true or when nothing is left that could go on: no
 * seat waits for the event loop, and no file is being written. It looks at what
 * is left, not at the time, so a slow machine does not change what it finds.
 */
async function overOrStuck(over: () => boolean) {
  const canGoOn = () =>
    process
      .getActiveResourcesInfo()
      .some((kind) => kind === "Immediate" || kind.includes("Req"));
  do await nextLoop();
  while (!over() && canGoOn());
}

/** Numbers of [0, 1), the same for a seed on every run. */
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

/** A day on which every seat does what `seed` makes of chance, until its moves are used up. */
async function walk(seed: number) {
  const random = numbersOf(seed);
  const below = (n: number) => Math.floor(random() * n);
  const left = new Map(
    [pm, risk, tech, health].map(({ id }) => [id, id === pm.id ? 60 : 25]),
  );
  const failing = new Map<string, number>();
  const trace: string[] = [];
  const answers: string[] = [];
  const chairPrompts: { prompt: string; at: number }[] = [];
  const endedByChair = new Set<number>();
  let floors = 0;
  let turns = 0;
  let words = 0;
  const hangs = () =>
    new Error(`The day hangs.\n${trace.slice(-40).join("\n")}`);
  const say = (seat: string) => `[words-${seat}-${String((words += 1))}]`;
  const pass = async () => {
    for (let n = below(random() < 0.2 ? 60 : 4); n > 0; n -= 1) {
      await nextLoop();
    }
  };
  const colleague = (but: string) => {
    const others = roster.seats.filter(({ id }) => id !== but);
    return others[below(others.length)]?.id ?? risk.id;
  };

  const move = (seat: string): Call => {
    const message = say(seat);
    if (seat === pm.id) {
      const picked = below(20);
      if (picked < 7) return ["speak", { message }];
      if (picked < 11) return ["speak", { message, next: colleague(seat) }];
      if (picked < 14) return ["speak", { end: true }];
      if (picked < 16) {
        return ["send_message", { to: [colleague(seat)], message }];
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
    const waiting = platform.orders.find(({ signedBy }) => signedBy === null);
    if (seat === risk.id && waiting !== undefined && random() < 0.5) {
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
      return ["send_message", { to: [colleague(seat)], message }];
    }
    return ["get_orders"];
  };

  const script: Script = async (call, callTool) => {
    const { id } = call.seat;
    if (id === pm.id) {
      chairPrompts.push({ prompt: call.prompt, at: platform.entries.length });
    }
    trace.push(`== ${id}: ${call.prompt.replaceAll("\n\n", " | ")}`);
    turns += 1;
    if (turns > MOST_TURNS) await new Promise(() => {});
    const fails = failing.get(id) ?? 0;
    if (fails > 0) {
      failing.set(id, fails - 1);
      throw new SessionFailure("no answer", undefined);
    }
    const act = async ([name, input]: Call) => {
      if (input?.next !== undefined) floors += 1;
      const answered = await callTool(name, input);
      trace.push(`${id} ${name} ${JSON.stringify(input ?? {})}: ${answered}`);
      answers.push(answered);
      if (name === "speak" && id !== pm.id && answered === "Said.") {
        expect(call.prompt).toContain(FLOOR_LINE);
      }
      if (name === "speak" && answered === MEETING_ENDED) {
        endedByChair.add(
          platform.entries.findLast(({ kind }) => kind === "meeting_end")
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
        throw new SessionFailure("no answer", undefined);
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
  return { team, answers, chairPrompts, endedByChair, floors };
}

describe("a day of chance", () => {
  it.each(SEEDS)(
    "settles with every meeting over, tells a seat of the others only at the start of its turns, and gives the portfolio manager no turn that nothing caused (seed %i)",
    async (seed) => {
      const { team, answers, chairPrompts, endedByChair, floors } =
        await walk(seed);
      for (const answered of answers) {
        for (const mark of OF_OTHERS) expect(answered).not.toContain(mark);
      }

      const entries = platform.entries;
      const chairDown = team.unsolved().some(({ seatId }) => seatId === pm.id);
      let meeting: { hands: Map<string, number> } | undefined;
      for (const { position, seat, kind } of entries) {
        if (kind === "meeting_start") {
          expect(meeting).toBeUndefined();
          expect(entries[position]).toMatchObject({
            seat: pm.id,
            kind: "said",
          });
          meeting = { hands: new Map() };
        } else if (kind === "meeting_end") {
          for (const [raiser, at] of meeting?.hands ?? []) {
            const told = chairPrompts.some(
              (given) =>
                given.at >= at - 1 &&
                given.at < position &&
                new RegExp(`Hands up: .*${roster.nameOf(raiser)}`).test(
                  given.prompt,
                ),
            );
            if (endedByChair.has(position) && roster.has(raiser)) {
              expect(told).toBe(true);
            }
          }
          expect(meeting).toBeDefined();
          meeting = undefined;
        } else if (kind === "said") {
          expect(meeting).toBeDefined();
          meeting?.hands.delete(seat);
        } else if (kind === "hand") meeting?.hands.set(seat, position);
        else if (kind === "hand_down") meeting?.hands.delete(seat);
        else if ((kind === "message" || kind === "report") && !chairDown) {
          expect(meeting).toBeUndefined();
        }
      }
      if (!chairDown) expect(meeting).toBeUndefined();

      const events = timelineLines(folders, DATE);
      const count = (holds: (line: string) => boolean) =>
        events.filter(holds).length;
      const of = (event: string, more = "") =>
        count(
          (line) => line.includes(`"event":"${event}"`) && line.includes(more),
        );
      const chairTurns = of("turn_start", `"seat":"${pm.id}"`);
      const causes =
        LINES_OF_THE_DAY +
        entries.filter(
          ({ seat, kind, toSeats }) =>
            kind === "hand" ||
            kind === "said" ||
            (seat !== pm.id &&
              (kind === "message" || kind === "report") &&
              toSeats.includes(pm.id)),
        ).length +
        floors +
        of("order", '"proposed"') +
        of("order", '"approved"') +
        of("seat_down");
      expect(chairTurns).toBeLessThanOrEqual(causes);
    },
  );
});
