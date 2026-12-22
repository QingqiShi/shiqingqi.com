"use client";

import * as stylex from "@stylexjs/stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import { meetingStateOf } from "../message-log/meeting-state-of.ts";
import type { TeamMeetingState } from "../views/load-team-meeting-state.ts";
import { agentLooks } from "./agent-looks.ts";
import { LiveStatus } from "./live-status.tsx";
import { SessionRoom } from "./session-room.tsx";
import { useLiveSession } from "./use-live-session.ts";

const styles = stylex.create({
  office: { maxInlineSize: "26rem" },
  room: { overflow: "hidden" },
});

/** The team at work in its office, while a session runs. It starts from what the page was rendered with, so its key is the session. */
export function LiveOffice({
  teamSessionId,
  team: rendered,
}: {
  teamSessionId: string;
  team: TeamMeetingState;
}) {
  const [first] = useState(rendered);
  const {
    agents,
    shown,
    now,
    working,
    contexts,
    subagents,
    ended,
    quietMinutes,
  } = useLiveSession({
    teamSessionId,
    messageLog: [],
    after: first.after,
    agents: first.agents,
    live: first,
  });
  const pm = agents.find((agent) => agent.role === "pm")?.id;
  return (
    <div css={[stack.tight, styles.office]}>
      <div css={[corner.radius_4, styles.room]}>
        <SessionRoom
          agents={agents.filter((agent) => !agent.dismissed)}
          looks={agentLooks(agents)}
          meetingState={meetingStateOf(shown, pm, first.meetingState)}
          now={now}
          working={working}
          contexts={contexts}
          subagents={subagents}
        />
      </div>
      <LiveStatus ended={ended} quietMinutes={quietMinutes} />
    </div>
  );
}
