"use client";

import { t } from "@tuja/i18n";
import { useState, type ReactNode } from "react";
import { meetingStateOf } from "../message-log/meeting-state-of.ts";
import type { TeamMeetingState } from "../views/load-team-meeting-state.ts";
import { agentLooks } from "./agent-looks.ts";
import { LatestSessionText } from "./latest-session-text.tsx";
import { LiveStatus } from "./live-status.tsx";
import { OfficeStage } from "./office-stage.tsx";
import { sessionPagePath } from "./session-page-path.ts";
import { deskCount, SessionRoom } from "./session-room.tsx";
import { SpeechBubble } from "./speech-bubble.tsx";
import { useLiveSession } from "./use-live-session.ts";

/** The team at work in its office, while a session runs, with `children` under what the manager says. It starts from what the page was rendered with, so its key is the session. */
export function LiveOffice({
  teamSessionId,
  team: rendered,
  children,
}: {
  teamSessionId: string;
  team: TeamMeetingState;
  children: ReactNode;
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
  const team = agents.filter((agent) => !agent.dismissed);
  return (
    <OfficeStage
      desks={deskCount(team, subagents)}
      bubble={
        <SpeechBubble
          path={sessionPagePath(teamSessionId, "room")}
          note={<LiveStatus ended={ended} quietMinutes={quietMinutes} />}
        >
          {ended ? (
            t({ en: "The session has ended.", zh: "这次工作已结束。" })
          ) : (
            <LatestSessionText session={{ status: "open", closing: null }} />
          )}
        </SpeechBubble>
      }
      under={children}
    >
      <SessionRoom
        agents={team}
        looks={agentLooks(agents)}
        meetingState={meetingStateOf(shown, pm, first.meetingState)}
        now={now}
        working={working}
        contexts={contexts}
        subagents={subagents}
        bleed
      />
    </OfficeStage>
  );
}
