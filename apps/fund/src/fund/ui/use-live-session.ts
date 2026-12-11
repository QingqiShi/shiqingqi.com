import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { LiveActivity } from "../views/load-live-activity.ts";
import type { RoomAgent } from "../views/load-live-message-log.ts";
import type { MessageLogLine } from "../views/load-team-session.ts";
import { fetchLiveMessageLog } from "./fetch-live-message-log.ts";

const POLL_MS = 2_000;
const NO_CONTEXTS: LiveActivity["contexts"] = {};
const STEP_MS = 900;
const NOW_MS = 5_000;
const BACKLOG = 6;
const REFRESH_AGAIN_MS = 10_000;
const QUIET_S = 60;

/** Who is busy, for how many whole minutes the runner has reported nothing, and how full each agent's context window is. */
interface Activity {
  quietMinutes: number;
  working: LiveActivity["working"];
  contexts: LiveActivity["contexts"];
}

function activityOf(live: LiveActivity | null): Activity | null {
  return live === null
    ? null
    : {
        quietMinutes:
          live.quietFor < QUIET_S ? 0 : Math.floor(live.quietFor / 60),
        working: live.working.toSorted((a, b) =>
          a.agent.localeCompare(b.agent),
        ),
        contexts: live.contexts,
      };
}

function stateFrom(from: { after: number; orders: string }) {
  return {
    queue: Array.of<MessageLogLine>(),
    last: from.after,
    orders: from.orders,
    /** The stamp of the team as last fetched; empty until the first poll fetches it. */
    agents: "",
    ended: false,
    refreshedAt: 0,
    nowSince: 0,
  };
}

function sameTeam(a: readonly RoomAgent[], b: readonly RoomAgent[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (agent, index) =>
        agent.id === b[index].id && agent.dismissed === b[index].dismissed,
    )
  );
}

/**
 * What a running session shows now. It asks the site for new entries every
 * two seconds and plays them one at a time. When the session ends, it
 * reloads the page. When `live` is null it does nothing, and no agent is
 * busy.
 */
export function useLiveSession({
  teamSessionId,
  messageLog,
  after,
  agents: firstAgents,
  live,
}: {
  teamSessionId: string;
  /** The entries shown from the start. */
  messageLog: MessageLogLine[];
  /** The position of the last entry that the page was rendered with; 0 when there is none. */
  after: number;
  agents: RoomAgent[];
  /** What the page was rendered with: the stamp of the session's orders, and who is busy (`activity` is null when the runner reports nothing). Null when the session is over. */
  live: { orders: string; activity: LiveActivity | null } | null;
}) {
  const router = useRouter();
  const isLive = live !== null;
  const [shown, setShown] = useState(messageLog);
  const [agents, setAgents] = useState(firstAgents);
  const [now, setNow] = useState<MessageLogLine | null>(null);
  const [activity, setActivity] = useState(() =>
    activityOf(live?.activity ?? null),
  );
  const [ended, setEnded] = useState(false);
  const [from, setFrom] = useState({ after, orders: live?.orders ?? "" });
  const [wasLive, setWasLive] = useState(isLive);
  if (isLive !== wasLive) {
    setWasLive(isLive);
    setShown(messageLog);
    setAgents(firstAgents);
    setNow(null);
    setActivity(activityOf(live?.activity ?? null));
    setEnded(false);
    setFrom({ after, orders: live?.orders ?? "" });
  }
  const liveRef = useRef(stateFrom(from));

  useEffect(() => {
    if (!isLive) return;
    const state = stateFrom(from);
    liveRef.current = state;
    let busy = false;
    const poll = async () => {
      if (busy || document.hidden) return;
      busy = true;
      const answer = await fetchLiveMessageLog(
        teamSessionId,
        state.last,
        state.agents,
      );
      busy = false;
      if (answer === null) return;
      const unseen = answer.messageLog.filter(
        (line) => line.position > state.last,
      );
      const newest = unseen.at(-1);
      if (newest !== undefined) {
        state.last = newest.position;
        state.queue.push(...unseen);
      }
      const team = answer.agents;
      if (team !== null) {
        state.agents = answer.agentsStamp;
        setAgents((current) => (sameTeam(current, team) ? current : team));
      }
      const heard = activityOf(answer.activity);
      setActivity((current) =>
        JSON.stringify(current) === JSON.stringify(heard) ? current : heard,
      );
      state.ended = answer.status !== "open";
      setEnded(state.ended);
      if (answer.orders !== state.orders) {
        state.orders = answer.orders;
        router.refresh();
      }
    };
    const onVisible = () => {
      void poll();
    };
    const timer = setInterval(onVisible, POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isLive, from, teamSessionId, router]);

  useEffect(() => {
    if (!isLive) return;
    const state = liveRef.current;
    const timer = setInterval(() => {
      if (state.queue.length === 0) {
        if (state.ended && Date.now() - state.refreshedAt > REFRESH_AGAIN_MS) {
          state.refreshedAt = Date.now();
          router.refresh();
        } else if (
          state.nowSince !== 0 &&
          Date.now() - state.nowSince > NOW_MS
        ) {
          state.nowSince = 0;
          setNow(null);
        }
        return;
      }
      const played = state.queue.splice(
        0,
        state.queue.length > BACKLOG ? state.queue.length : 1,
      );
      state.nowSince = Date.now();
      setShown((lines) => [...lines, ...played]);
      setNow(played.at(-1) ?? null);
    }, STEP_MS);
    return () => {
      clearInterval(timer);
    };
  }, [isLive, from, router]);

  const quietMinutes = ended ? 0 : (activity?.quietMinutes ?? 0);
  let working: ReadonlyMap<string, string | null> | null = new Map();
  if (isLive) {
    working =
      activity === null || ended || quietMinutes > 0
        ? null
        : new Map(activity.working.map(({ agent, tool }) => [agent, tool]));
  }
  const contexts = activity?.contexts ?? NO_CONTEXTS;
  return {
    shown,
    agents,
    now,
    ended,
    /** How full each agent's context window is, by agent, as the runner last reported it. */
    contexts,
    /** For how many whole minutes the runner has reported nothing. */
    quietMinutes,
    /** The agents in a turn, each with the tool it called last in the turn; null when it is not known. */
    working,
  };
}
