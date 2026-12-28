import { CONCLUSION } from "../decisions/decisions-schema.ts";
import { placeSteps, type Places } from "./place-steps.ts";

export interface MapLink {
  from: string;
  to: string;
}

/** A place across the map: a part of its width, in percent, plus pixels. */
export interface Across {
  pct: number;
  px: number;
}

/** A place down the map: pixels from a line of its grid. The rows of steps and the channels between them take turns, so the row `r` starts at the line `2r` and the channel under it at the line `2r + 1`. */
export interface Down {
  line: number;
  px: number;
}

export interface Turn {
  x: Across;
  y: Down;
}

/** A link as a line through its turns, each straight across or straight down from the one before. The last turn is the tip of the arrow. */
export interface MapRoute extends MapLink {
  turns: Turn[];
  isLoop: boolean;
}

export interface MapLayout {
  columns: number;
  /** The step in each column of each row, from the top. The conclusion stands under the last row and is not in it. */
  rows: (string | null)[][];
  /** The space under each row, in pixels. */
  channels: number[];
  /** The space between two columns, in pixels. */
  gap: number;
  /** The space that lines take beside the first and the last column, in pixels. */
  outer: { start: number; end: number };
  routes: MapRoute[];
}

/** Every distance of the lines, in pixels, before the scale. */
const PORT = 12;
/** Where the lines leave the bottom of a step, from its middle. No other line stands at these places. */
const OUT_PORTS = [1, 2, 3, 0.75, 1.75, 2.75, 1.25, 2.25, 3.25, 0.25];
/** Where a line runs down through a column that has no step there, from its middle. */
const THROUGH = [0.5, -0.5, 2.5, -2.5, 3.5, -3.5];
/** Where a line of its own enters a step that other lines enter in the middle. */
const OWN_PORT = 1.5;
const LANE = 5;
const LANE_SIDE = 6.5;
const FIRST_TRACK = 11;
const TRACK = 8;
const LAST_TRACK = 17;
const EMPTY_CHANNEL = 26;
/** Where a line leaves or enters the side of a step, from its top. */
const SIDE = 26;
/** The least space between two columns when a line goes straight across it, so that its arrow has a line in front of it. */
const ACROSS_GAP = 20;
/** The widths of the map between which nothing overlaps. */
const WIDTHS = [300, 740];

/** A way down the map: a gap, from 0 at the left edge to the number of columns at the right edge, or a column. */
type Way = { gap: number } | { column: number };
type Spot = Way & { px: number };

interface Lane {
  net: string;
  way: Way;
  /** The rows are the even numbers and the channels the odd ones. */
  from: number;
  to: number;
  px: number;
}

interface Drawn extends MapLink {
  /** Lines with the same net may lie on each other: they lead to the same step. */
  net: string;
  isLoop: boolean;
  source: { row: number; column: number };
  target: { row: number; column: number | null };
  lanes: Lane[];
}

/** Whether a link goes straight across, to the step beside its cause. */
const isAcross = ({ source, target }: Drawn) => source.row === target.row;

interface Track {
  net: string;
  across: Spot[];
  above: Spot[];
  below: Spot[];
  level: number;
}

const keyOf = (way: Way) =>
  "gap" in way ? `gap${String(way.gap)}` : `column${String(way.column)}`;
/** The middle of a way, in columns from the middle of the first one. */
const middleOf = (way: Way) => ("gap" in way ? way.gap - 0.5 : way.column);

function cheapest<T>(options: readonly T[], costOf: (option: T) => number): T {
  return options.reduce((best, option) =>
    costOf(option) < costOf(best) - 1e-9 ? option : best,
  );
}

class LaneBook {
  readonly lanes: Lane[] = [];

  /** How crowded a way is for a line of `net`, which may join its own net's lane. */
  crowd(way: Way, net: string, from: number, to: number): number {
    const others = this.lanes.filter(
      (lane) =>
        keyOf(lane.way) === keyOf(way) && lane.from <= to && from <= lane.to,
    );
    const nets = new Set(others.map((lane) => lane.net));
    if (nets.has(net)) return -0.4;
    // Every lane after the first makes the gap wider and all steps narrower.
    return "gap" in way ? 0.7 * nets.size ** 1.5 : 0.3 * nets.size;
  }

  take(way: Way, net: string, from: number, to: number): Lane {
    const mine = this.lanes.find(
      (lane) =>
        lane.net === net &&
        keyOf(lane.way) === keyOf(way) &&
        lane.from <= to &&
        from <= lane.to,
    );
    if (mine !== undefined) {
      mine.from = Math.min(mine.from, from);
      mine.to = Math.max(mine.to, to);
      return mine;
    }
    const lane = { net, way, from, to, px: 0 };
    this.lanes.push(lane);
    return lane;
  }
}

/** Gives each line that runs past a row the way that it takes. */
function takeLanes(drawn: readonly Drawn[], places: Places): LaneBook {
  const book = new LaneBook();
  const { rows, columns } = places;
  const gaps = Array.from({ length: columns + 1 }, (_, gap) => ({ gap }));
  const edge = (way: Way) =>
    "gap" in way && (way.gap === 0 || way.gap === columns) ? 0.4 : 0;
  const byLength = drawn.toSorted(
    (a, b) =>
      Math.abs(a.target.row - a.source.row) -
      Math.abs(b.target.row - b.source.row),
  );
  for (const link of byLength) {
    const { source, target, net } = link;
    if (link.isLoop) {
      const column = target.column ?? 0;
      const top = 2 * target.row;
      const bottom = 2 * source.row;
      const ways = [source.column, source.column + 1].flatMap((first) =>
        [column, column + 1].map((last) => ({
          first: { gap: first },
          last: { gap: last },
        })),
      );
      const { first, last } = cheapest(
        ways,
        (way) =>
          3 * Math.abs(way.first.gap - way.last.gap) +
          edge(way.first) +
          edge(way.last) +
          book.crowd(way.first, net, top, bottom) +
          book.crowd(way.last, net, top, bottom),
      );
      link.lanes =
        first.gap === last.gap
          ? [book.take(first, net, top, bottom)]
          : [
              book.take(first, net, top + 1, bottom),
              book.take(last, net, top, top + 1),
            ];
    } else if (target.row - source.row > 1) {
      const passed = rows.slice(source.row + 1, target.row);
      const ways: Way[] = [
        ...gaps,
        ...Array.from({ length: columns }, (_, column) => ({
          column,
        })).filter(({ column }) => passed.every((row) => row[column] === null)),
      ];
      const from = 2 * source.row + 1;
      const to = 2 * target.row - 1;
      const way = cheapest(ways, (option) => {
        const x = middleOf(option);
        return (
          Math.abs(x - source.column) +
          Math.abs(x - (target.column ?? x)) +
          edge(option) +
          book.crowd(option, net, from, to)
        );
      });
      link.lanes = [book.take(way, net, from, to)];
    }
  }
  return book;
}

/** Sets the lanes of each way side by side, and gives the number of lanes in each gap. */
function spreadLanes(
  lanes: readonly Lane[],
  drawn: readonly Drawn[],
  columns: number,
): number[] {
  const linkOf = new Map(drawn.map((link) => [link.net, link]));
  const counts = Array.from({ length: columns + 1 }, () => 0);
  for (const way of new Map(
    lanes.map((lane) => [keyOf(lane.way), lane.way]),
  ).values()) {
    const placed: { lane: Lane; slot: number }[] = [];
    const own = lanes
      .filter((lane) => keyOf(lane.way) === keyOf(way))
      .toSorted((a, b) => a.from - b.from);
    for (const lane of own) {
      const link = linkOf.get(lane.net);
      if ("column" in way && link?.target.column === way.column) {
        lane.px = portInto(link, drawn, way.column);
        continue;
      }
      const taken = new Set(
        placed
          .filter(
            (other) => other.lane.from <= lane.to && lane.from <= other.lane.to,
          )
          .map(({ slot }) => slot),
      );
      let slot = 0;
      while (taken.has(slot)) slot += 1;
      placed.push({ lane, slot });
    }
    const count = Math.max(0, ...placed.map(({ slot }) => slot + 1));
    if ("gap" in way) counts[way.gap] = count;
    for (const { lane, slot } of placed) {
      lane.px =
        "column" in way
          ? PORT * (THROUGH[slot] ?? 4 + slot / 10)
          : way.gap === 0
            ? -(LANE_SIDE + slot * LANE)
            : way.gap === columns
              ? LANE_SIDE + slot * LANE
              : (slot - (count - 1) / 2) * LANE;
    }
  }
  return counts;
}

/** Where a line that comes from `from` enters its step, from the middle: a line of its own stands beside the others. */
function portInto(link: Drawn, drawn: readonly Drawn[], from: number): number {
  const isAlone = drawn.every(
    (other) =>
      other === link || other.isLoop || isAcross(other) || other.to !== link.to,
  );
  if (link.net === link.to || isAlone) return 0;
  return PORT * (from < (link.target.column ?? 0) ? -OWN_PORT : OWN_PORT);
}

/** Where each line leaves its step and enters the next one. */
function takePorts(drawn: readonly Drawn[], columns: number) {
  const forward = drawn.filter((link) => !link.isLoop && !isAcross(link));
  const enters = new Map<Drawn, Spot>();
  const leaves = new Map<Drawn, Spot>();
  const laneOf = (link: Drawn) => link.lanes.at(0);
  for (const link of forward) {
    const { source, target } = link;
    const lane = laneOf(link);
    const from: Spot =
      lane === undefined
        ? { column: source.column, px: 0 }
        : { ...lane.way, px: lane.px };
    if (target.column !== null) {
      const px = portInto(link, drawn, middleOf(from));
      enters.set(link, { column: target.column, px });
    } else if ("gap" in from && (from.gap === 0 || from.gap === columns)) {
      const inwards = PORT * (link.net === link.to ? 2.25 : 1.25);
      enters.set(
        link,
        from.gap === 0
          ? { column: 0, px: -inwards }
          : { column: columns - 1, px: inwards },
      );
    } else enters.set(link, from);
  }
  for (const source of new Set(forward.map((link) => link.source))) {
    const turning: { link: Drawn; reach: number }[] = [];
    for (const link of forward.filter((other) => other.source === source)) {
      const lane = laneOf(link);
      const next: Spot =
        lane === undefined
          ? (enters.get(link) ?? { column: source.column, px: 0 })
          : { ...lane.way, px: lane.px };
      if ("column" in next && next.column === source.column) {
        leaves.set(link, next);
      } else {
        const end = link.target.column ?? middleOf(next);
        turning.push({
          link,
          reach: middleOf(next) - source.column + (end - source.column) / 100,
        });
      }
    }
    for (const side of [-1, 1]) {
      turning
        .filter(({ reach }) => Math.sign(reach) === side)
        .sort((a, b) => Math.abs(a.reach) - Math.abs(b.reach))
        .forEach(({ link }, index) => {
          leaves.set(link, {
            column: source.column,
            px: side * PORT * (OUT_PORTS[index] ?? 3.5 + index / 50),
          });
        });
    }
  }
  return { enters, leaves };
}

/** The number of crossings between two tracks when `a` runs above `b`. */
function crossings(a: Track, b: Track, xOf: (spot: Spot) => number): number {
  const within = (spots: Spot[], { across }: Track) => {
    const xs = across.map(xOf);
    return spots.filter((spot) => {
      const x = xOf(spot);
      return x > Math.min(...xs) && x < Math.max(...xs);
    }).length;
  };
  return within(a.below, b) + within(b.above, a);
}

/** Puts the tracks of a channel in the order with the fewest crossings, each as high as the ones that it would lie on allow, and gives the number of levels. */
function stackTracks(
  tracks: Track[],
  xAt: (spot: Spot, width: number) => number,
): number {
  const xOf = (spot: Spot) => xAt(spot, WIDTHS[0]);
  const costOf = (order: readonly Track[]) =>
    order.reduce(
      (sum, a, index) =>
        sum +
        order
          .slice(index + 1)
          .reduce((rest, b) => rest + crossings(a, b, xOf), 0),
      0,
    );
  let order = tracks;
  for (let improved = true; improved;) {
    improved = false;
    for (const track of tracks) {
      const others = order.filter((other) => other !== track);
      const options = Array.from({ length: tracks.length }, (_, index) =>
        others.toSpliced(index, 0, track),
      );
      const best = cheapest([order, ...options], costOf);
      if (best !== order) {
        order = best;
        improved = true;
      }
    }
  }
  const overlap = (a: Track, b: Track) =>
    WIDTHS.some((width) => {
      const [as, bs] = [a, b].map(({ across }) =>
        across.map((spot) => xAt(spot, width)),
      );
      return (
        Math.min(...as) < Math.max(...bs) + PORT &&
        Math.min(...bs) < Math.max(...as) + PORT
      );
    });
  let levels = 0;
  order.forEach((track, index) => {
    track.level = Math.max(
      0,
      ...order
        .slice(0, index)
        .filter((other) => overlap(track, other))
        .map((other) => other.level + 1),
    );
    levels = Math.max(levels, track.level + 1);
  });
  return levels;
}

/**
 * Lays out a map of cause and effect: the steps in rows of up to three, every
 * step above what it causes or beside it, and the links as lines straight
 * across and straight down. The heights of the steps are not known, so a place down the
 * map counts from a line of its grid. A link that closes a loop goes up.
 * `scale` makes every distance of the lines smaller.
 */
export function layOutMap(
  {
    steps,
    links,
    weakest,
  }: {
    steps: readonly { id: string }[];
    links: readonly MapLink[];
    weakest?: { step: string; from: string | null };
  },
  scale = 1,
): MapLayout {
  const places = placeSteps(
    steps.map(({ id }) => id),
    links,
  );
  const { rows, columns, loops } = places;
  const placeOf = new Map(
    rows.flatMap((ids, row) =>
      ids.flatMap((id, column) => (id === null ? [] : [[id, { row, column }]])),
    ),
  );
  const drawn = links.flatMap((link, index): Drawn[] => {
    const { from, to } = link;
    const source = placeOf.get(from);
    const target =
      to === CONCLUSION ? { row: rows.length, column: null } : placeOf.get(to);
    if (source === undefined || target === undefined) return [];
    const isLoop = loops.has(link);
    const isOwn = isLoop || (weakest?.from === from && weakest.step === to);
    const net = isOwn ? `own ${String(index)}` : to;
    return [{ from, to, net, isLoop, source, target, lanes: [] }];
  });
  const { lanes } = takeLanes(drawn, places);
  const counts = spreadLanes(lanes, drawn, columns);
  const { enters, leaves } = takePorts(drawn, columns);
  const roomFor = (count: number) =>
    2 * LANE_SIDE + Math.max(0, count - 1) * LANE;
  const gap = Math.max(
    ...counts.slice(1, -1).map(roomFor),
    roomFor(0),
    drawn.some(isAcross) ? ACROSS_GAP : 0,
  );

  const across = (spot: Spot): Across => {
    const isGap = "gap" in spot;
    const pct = ((isGap ? spot.gap : spot.column + 0.5) * 100) / columns;
    const px = isGap
      ? spot.gap === 0 || spot.gap === columns
        ? 0
        : (gap * (spot.gap - columns)) / columns + gap / 2
      : (gap * (2 * spot.column - columns + 1)) / (2 * columns);
    return { pct, px: (px + spot.px) * scale };
  };
  const xAt = (spot: Spot, width: number) => {
    const { pct, px } = across(spot);
    return (pct * width * scale) / 100 + px;
  };

  const tracks = rows.map(() => new Map<string, Track>());
  const trackIn = (channel: number, link: Drawn, above: Spot, below: Spot) => {
    if (xAt(above, WIDTHS[0]) === xAt(below, WIDTHS[0])) return;
    const track = tracks[channel].get(link.net) ?? {
      net: link.net,
      across: [],
      above: [],
      below: [],
      level: 0,
    };
    track.across.push(above, below);
    track.above.push(above);
    track.below.push(below);
    tracks[channel].set(link.net, track);
  };
  const spotOf = (lane: Lane): Spot => ({ ...lane.way, px: lane.px });
  for (const link of drawn) {
    const first = link.lanes.at(0);
    const last = link.lanes.at(1);
    const leave = leaves.get(link);
    const enter = enters.get(link);
    if (link.isLoop) {
      if (first !== undefined && last !== undefined)
        trackIn(link.target.row, link, spotOf(last), spotOf(first));
    } else if (leave !== undefined && enter !== undefined) {
      if (first === undefined) trackIn(link.source.row, link, leave, enter);
      else {
        trackIn(link.source.row, link, leave, spotOf(first));
        trackIn(link.target.row - 1, link, spotOf(first), enter);
      }
    }
  }
  const channels = tracks.map((channel) => {
    const levels = stackTracks([...channel.values()], xAt);
    return (
      scale *
      (levels === 0
        ? EMPTY_CHANNEL
        : FIRST_TRACK + (levels - 1) * TRACK + LAST_TRACK)
    );
  });
  const trackAt = (channel: number, net: string): Down => ({
    line: 2 * channel + 1,
    px: scale * (FIRST_TRACK + (tracks[channel].get(net)?.level ?? 0) * TRACK),
  });

  /** How many lines already use the sides at a gap, in each row. */
  const sides = new Map<string, number>();
  const sideOf = (row: number, beside: number): Down => {
    const key = `${String(row)} ${String(beside)}`;
    const used = sides.get(key) ?? 0;
    sides.set(key, used + 1);
    const away = Math.ceil(used / 2) * (used % 2 === 0 ? -1 : 1);
    return { line: 2 * row, px: scale * (SIDE + away * TRACK) };
  };
  const edgeOf = (column: number, beside: number): Across => ({
    pct: (beside * 100) / columns,
    px:
      beside === column
        ? (scale * column * gap) / columns
        : (scale * gap * (column + 1 - columns)) / columns,
  });

  const routes = drawn.map((link): MapRoute => {
    const { from, to, net, isLoop, source, target } = link;
    const first = link.lanes.at(0);
    const last = link.lanes.at(-1);
    const turns: Turn[] = [];
    if (isAcross(link)) {
      const end = target.column ?? 0;
      const beside = Math.max(source.column, end);
      const y = sideOf(source.row, beside);
      turns.push(
        { x: edgeOf(source.column, beside), y },
        { x: edgeOf(end, beside), y },
      );
    } else if (isLoop && first !== undefined && last !== undefined) {
      const start = "gap" in first.way ? first.way.gap : 0;
      const end = "gap" in last.way ? last.way.gap : 0;
      const low = sideOf(source.row, start);
      const high = sideOf(target.row, end);
      turns.push(
        { x: edgeOf(source.column, start), y: low },
        { x: across(spotOf(first)), y: low },
      );
      if (last !== first) {
        const y = trackAt(target.row, net);
        turns.push(
          { x: across(spotOf(first)), y },
          { x: across(spotOf(last)), y },
        );
      }
      turns.push(
        { x: across(spotOf(last)), y: high },
        { x: edgeOf(target.column ?? 0, end), y: high },
      );
    } else {
      const spots = [
        leaves.get(link),
        first === undefined ? undefined : spotOf(first),
        enters.get(link),
      ].filter((spot) => spot !== undefined);
      const top = { line: 2 * source.row + 1, px: 0 };
      turns.push({ x: across(spots[0]), y: top });
      spots.slice(1).forEach((spot, index) => {
        const x = across(spot);
        const before = across(spots[index]);
        if (before.pct === x.pct && before.px === x.px) return;
        const channel = index === 0 ? source.row : target.row - 1;
        const y = trackAt(channel, net);
        turns.push({ x: before, y }, { x, y });
      });
      turns.push({
        x: turns[turns.length - 1].x,
        y: { line: 2 * target.row, px: 0 },
      });
    }
    return { from, to, isLoop, turns };
  });

  const outerRoom = (count: number) =>
    count === 0 ? 0 : scale * (LANE_SIDE + (count - 1) * LANE + 2);
  return {
    columns,
    rows,
    channels,
    gap: gap * scale,
    outer: { start: outerRoom(counts[0]), end: outerRoom(counts[columns]) },
    routes,
  };
}
