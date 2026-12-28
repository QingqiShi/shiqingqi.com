import { describe, expect, it } from "vitest";
import { CONCLUSION } from "../decisions/decisions-schema.ts";
import { layOutMap, type MapLayout, type MapLink } from "./lay-out-map.ts";

const ROW_HEIGHT = 90;

/** Links from words such as `a>b b>`, where a link to nothing leads to the conclusion. */
function graphOf(words: string, weakest?: { step: string; from: string }) {
  const links = words.split(/\s+/).map((word): MapLink => {
    const [from, to] = word.split(">");
    return { from, to: to === "" ? CONCLUSION : to };
  });
  const ids = new Set(
    links.flatMap(({ from, to }) => (to === CONCLUSION ? [from] : [from, to])),
  );
  return {
    steps: [...ids].map((id) => ({ id })),
    links,
    weakest: weakest ?? { step: [...ids][0], from: null },
  };
}

type Graph = ReturnType<typeof graphOf>;

/** A made-up graph of `count` steps, each of which leads on, always the same for the same `seed`. */
function madeUpGraph(count: number, linkCount: number, seed: number): Graph {
  let state = seed;
  const below = (n: number) => {
    state = (state * 48271) % 2147483647;
    return state % n;
  };
  const pairs = new Set<string>();
  for (let index = 0; index < count; index += 1) {
    const to = index + 1 + below(5);
    pairs.add(`s${String(index)}>${to < count ? `s${String(to)}` : ""}`);
  }
  while (pairs.size < linkCount) {
    const from = below(count);
    const to = below(8) === 0 ? below(count) : from + 1 + below(9);
    if (from === to) continue;
    pairs.add(`s${String(from)}>${to < count ? `s${String(to)}` : ""}`);
  }
  const graph = graphOf([...pairs].join(" "));
  const { from, to } = graph.links[below(linkCount)];
  return { ...graph, weakest: { step: to, from } };
}

/** The straight parts of each line, in pixels, at a width of the map. */
function partsAt(layout: MapLayout, width: number) {
  const lineAt = [0];
  for (const channel of layout.channels) {
    lineAt.push(lineAt[lineAt.length - 1] + ROW_HEIGHT);
    lineAt.push(lineAt[lineAt.length - 1] + channel);
  }
  return layout.routes.map(({ turns }) => {
    const points = turns.map(({ x, y }) => ({
      x: (x.pct * width) / 100 + x.px,
      y: lineAt[y.line] + y.px,
    }));
    return points.slice(1).map((to, index) => ({ from: points[index], to }));
  });
}

type Part = ReturnType<typeof partsAt>[number][number];

/** Two parts that lie on each other for more than a point. */
function lieOnEachOther(a: Part, b: Part): boolean {
  const along = (axis: "x" | "y", across: "x" | "y") => {
    const flat = [a.from, a.to, b.from, b.to].map((point) => point[across]);
    if (Math.max(...flat) - Math.min(...flat) > 0.5) return false;
    const start = Math.max(
      Math.min(a.from[axis], a.to[axis]),
      Math.min(b.from[axis], b.to[axis]),
    );
    const end = Math.min(
      Math.max(a.from[axis], a.to[axis]),
      Math.max(b.from[axis], b.to[axis]),
    );
    return end - start > 0.5;
  };
  return along("x", "y") || along("y", "x");
}

const columnOf = ({ rows }: MapLayout, id: string) =>
  Math.max(...rows.map((row) => row.indexOf(id)));

function expectReadable(graph: Graph) {
  const layout = layOutMap(graph);
  const rowOf = new Map(
    layout.rows.flatMap((row, index) =>
      row.flatMap((id) => (id === null ? [] : [[id, index]])),
    ),
  );
  expect([...rowOf.keys()].sort()).toEqual(
    graph.steps.map(({ id }) => id).sort(),
  );
  expect(layout.columns).toBeLessThanOrEqual(3);
  expect(layout.routes).toHaveLength(graph.links.length);
  for (const { from, to, isLoop } of layout.routes) {
    const down = (rowOf.get(to) ?? layout.rows.length) - (rowOf.get(from) ?? 0);
    const isBeside =
      down === 0 &&
      Math.abs(columnOf(layout, from) - columnOf(layout, to)) === 1;
    expect(isLoop ? down < 0 : down > 0 || isBeside, `${from}>${to}`).toBe(
      true,
    );
  }
  const { weakest } = graph;
  const mayMerge = (a: MapLayout["routes"][number], b: typeof a) =>
    a.to === b.to &&
    [a, b].every(
      ({ from, to, isLoop }) =>
        !isLoop && !(weakest.from === from && weakest.step === to),
    );
  for (const width of [300, 343, 740]) {
    const parts = partsAt(layout, width);
    const covered = layout.routes.flatMap((a, i) =>
      layout.routes.slice(i + 1).flatMap((b, offset) => {
        const j = i + 1 + offset;
        return !mayMerge(a, b) &&
          parts[i].some((one) =>
            parts[j].some((other) => lieOnEachOther(one, other)),
          )
          ? [`${a.from}>${a.to} on ${b.from}>${b.to} at ${String(width)}`]
          : [];
      }),
    );
    expect(covered).toEqual([]);
  }
  return layout;
}

describe("layOutMap", () => {
  it("draws a straight chain as one column", () => {
    const { columns, rows } = expectReadable(graphOf("a>b b>c c>"));
    expect(columns).toBe(1);
    expect(rows).toEqual([["a"], ["b"], ["c"]]);
  });

  it("sends only the link that closes a loop up, also when a step leads nowhere else", () => {
    const loop = expectReadable(graphOf("a>b b>c c>a c>d d>"));
    expect(loop.routes.filter(({ isLoop }) => isLoop)).toMatchObject([
      { from: "c", to: "a" },
    ]);
    expectReadable(graphOf("a>b b>a a>"));
  });

  it("keeps the lines apart when links skip rows and one step has many causes", () => {
    expectReadable(graphOf("a>b b>c c>d d> a>d a>c a> b> b>d"));
    expectReadable(graphOf("a> b> c> d> e> f> g> a>b"));
    expectReadable(
      graphOf("a>x b>x c>x d>x e>x x>y y> a>y b>", { step: "x", from: "c" }),
    );
  });

  it("keeps the lines apart in large made-up graphs with loops", () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      expectReadable(madeUpGraph(30, 60, seed));
      expectReadable(madeUpGraph(30, 45, seed));
      expectReadable(madeUpGraph(12, 20, seed));
    }
  });
});
