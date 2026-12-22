"use client";

import { MANAGER_LOOK } from "./agent-looks.ts";
import type { DrawnAgent } from "./drawn-agents.ts";
import { officeLayout, OfficeScene } from "./office-scene.tsx";
import { STILL_ROOM, StillRoom } from "./still-room.tsx";

const MANAGER: DrawnAgent = {
  id: "manager",
  subagent: false,
  look: MANAGER_LOOK,
  label: "",
  doing: null,
  pose: "idle",
  bubble: null,
  laptop: "closed",
  hand: false,
  hop: null,
  phase: 0,
  context: null,
};
const LAYOUT = officeLayout([MANAGER]);
const noFlights = () => null;

/** The office while no session runs: the manager sits alone at its desk with the laptop closed, and the whiteboard says why. */
export function StillOffice({
  board,
}: {
  /** One line, or two with a line break between them. */
  board: string;
}) {
  return (
    <div role="img" aria-label={board.replaceAll("\n", " ")}>
      <StillRoom>
        <OfficeScene
          layout={LAYOUT}
          room={STILL_ROOM}
          board={board}
          nowKey=""
          flights={noFlights}
        />
      </StillRoom>
    </div>
  );
}
