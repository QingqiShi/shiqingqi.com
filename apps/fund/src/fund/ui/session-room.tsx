"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { useReducedMotion } from "@tuja/ui/motion/use-reduced-motion";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { motionConstants } from "@tuja/ui/primitives/motion.stylex";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";
import { space } from "@tuja/ui/tokens.stylex";
import { useEffect, useState, type ReactNode } from "react";
import type { MeetingState } from "../message-log/meeting-state-of.ts";
import type { AgentContext } from "../runner-events/agent-context-of.ts";
import type { Subagents } from "../runner-events/step-subagents.ts";
import type { RoomAgent } from "../views/load-live-message-log.ts";
import type { MessageLogLine } from "../views/load-team-session.ts";
import type { AgentLook } from "./agent-looks.ts";
import {
  drawnAgents,
  drawnSubagents,
  isLetter,
  type DrawnAgent,
} from "./drawn-agents.ts";
import { meetingHits, meetingLayout, MeetingScene } from "./meeting-scene.tsx";
import { MessageFlight, type Point } from "./message-flight.tsx";
import { officeHits, officeLayout, OfficeScene } from "./office-scene.tsx";
import { overBox, type Box } from "./over-box.ts";
import { ROOM_WIDTH, RoomBackdrop } from "./room-wall.tsx";
import { useAgentLabel, useSubagentLabel } from "./use-agent-label.ts";
import { useToolLabel } from "./use-tool-label.ts";

const FADE_MS = 320;
const noFlights = () => null;
const NO_CONTEXTS: Readonly<Partial<Record<string, AgentContext>>> = {};
const NO_SUBAGENTS: Subagents = {};

const fadeIn = stylex.keyframes({
  "0%": { opacity: 0 },
  "100%": { opacity: 1 },
});

const styles = stylex.create({
  frame: { position: "relative" },
  // In a size container, the room also fits its height.
  fit: (inlineSize: string) => ({ inlineSize, marginInline: "auto" }),
  backdrop: {
    position: "absolute",
    inset: 0,
    inlineSize: "100%",
    blockSize: "100%",
    overflow: "visible",
    pointerEvents: "none",
  },
  over: {
    position: "absolute",
    insetBlockStart: space._2,
    insetInlineStart: space._2,
  },
  room: {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    inlineSize: "100%",
  },
  shape: (width: number, height: number) => ({
    aspectRatio: `${String(width)} / ${String(height)}`,
  }),
  layer: { position: "absolute", inset: 0 },
  hits: { position: "absolute", inset: 0 },
  hit: { cursor: "pointer" },
  fadeIn: {
    animationName: {
      default: fadeIn,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: `${String(FADE_MS)}ms`,
    animationTimingFunction: "ease-out",
    animationFillMode: "both",
  },
});

const ROLE_ORDER = ["pm", "risk"];

function roleRank(agent: RoomAgent): number {
  const rank = ROLE_ORDER.indexOf(agent.role);
  return rank === -1 ? ROLE_ORDER.length : rank;
}

/** A team of each size from 1 to `atMost`, made of the drawn agents. A room of seven or eight has smaller desks than one of six. */
function sizesTo(
  drawn: readonly DrawnAgent[],
  atMost = drawn.length,
): DrawnAgent[][] {
  return Array.from({ length: atMost }, (_, size) =>
    Array.from({ length: size + 1 }, (_, i) => drawn[i % drawn.length]),
  );
}

/**
 * The team of a session as pixel scenes, drawn the way Buddy is drawn. While
 * the agents work apart, the scene is the office: each agent sits at a desk
 * with a laptop that is lit while the agent is in a turn, and a bubble shows
 * the tool the agent uses. Each sub-agent at work sits at a desk of its own
 * after the team's, named by its task, and leaves when it ends. The room
 * keeps the height of the most desks it has shown. While the portfolio
 * manager holds a meeting, the scene is the meeting room, with the agents
 * around a long table. The room shows who speaks, who sent a private message
 * to whom, and whose hand is up. The scenes cross-fade when a meeting starts
 * or ends. The office board says when the session is over.
 */
export function SessionRoom({
  agents: team,
  looks,
  meetingState,
  now,
  working,
  contexts = NO_CONTEXTS,
  subagents = NO_SUBAGENTS,
  atMost,
  over,
  bleed = false,
  fit = false,
  onAgent,
}: {
  /** The team now, oldest first. */
  agents: readonly RoomAgent[];
  /** How each agent looks, fixed by the order in which the agents were hired. */
  looks: ReadonlyMap<string, AgentLook>;
  meetingState: MeetingState;
  /** The entry being shown as happening now. */
  now: MessageLogLine | null;
  /** The agents that are in a turn, each with the tool it called last in that turn, or null before its first call. The map is null when this is not known, and every agent is then drawn as neither busy nor idle. */
  working: ReadonlyMap<string, string | null> | null;
  /** How full each agent's context window is, by agent. */
  contexts?: Readonly<Partial<Record<string, AgentContext>>>;
  /** The sub-agents at work. */
  subagents?: Subagents;
  /** The most desks the session needs at once, for its team and its sub-agents. The room keeps the height for them from the start. */
  atMost?: number;
  /** Shown over the top-start corner of the room, such as whether the session is live. */
  over?: ReactNode;
  /** Whether the wall and the floor extend past the drawing, for a stage that is larger than the room. */
  bleed?: boolean;
  /** Whether the room also fits the height of its container, which must then be a container of size. */
  fit?: boolean;
  /** Called when the reader taps an agent, with the element tapped. */
  onAgent?: (agentId: string, from: HTMLElement) => void;
}) {
  const locale = useLocale();
  const reducedMotion = useReducedMotion();
  const agentLabel = useAgentLabel();
  const helpers = Object.values(subagents);
  const subagentLabel = useSubagentLabel(helpers);
  const toolLabel = useToolLabel();
  const meetingText = t({ en: "Meeting", zh: "开会中" });
  const apartText = t({ en: "Working", zh: "工作中" });
  const closedText = t({ en: "Done for now", zh: "已收工" });
  const interruptedText = t({ en: "Interrupted", zh: "中断了" });
  const teamText =
    team.length === 1
      ? t({ en: "The team: 1 agent.", zh: "团队共 1 人。" })
      : t({
          en: "The team: {count} agents.",
          zh: "团队共 {count} 人。",
        }).replace("{count}", String(team.length));
  const workingText = t({ en: "Busy: {who}.", zh: "正在工作：{who}。" });
  const doingText = t({ en: "{agent} ({doing})", zh: "{agent}（{doing}）" });
  const separator = t({ en: ", ", zh: "、" });
  const contextText = t({
    en: "Context to compaction: {who}.",
    zh: "上下文到压缩点：{who}。",
  });
  const filledText = t({
    en: "{agent} {tokens} of {compactAt}",
    zh: "{agent} {tokens} / {compactAt}",
  });
  const openText = t({
    en: "Open {agent}'s transcript",
    zh: "打开{agent}的完整记录",
  });

  const agents = team.toSorted((a, b) => roleRank(a) - roleRank(b));
  const officeText =
    meetingState.over === undefined
      ? apartText
      : meetingState.over === "closed"
        ? closedText
        : interruptedText;
  const scene = meetingState.meeting ? "meeting" : "office";
  const [shown, setShown] = useState<{
    scene: "meeting" | "office";
    leaving: "meeting" | "office" | null;
  }>({ scene, leaving: null });
  if (shown.scene !== scene) {
    setShown({ scene, leaving: reducedMotion ? null : shown.scene });
  }
  useEffect(() => {
    if (shown.leaving === null) return;
    const timer = setTimeout(() => {
      setShown((current) => ({ scene: current.scene, leaving: null }));
    }, FADE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [shown]);

  const drawn = drawnAgents({
    team: agents,
    looks,
    meetingState,
    now,
    working,
    contexts,
    agentLabel,
    toolLabel,
  });
  const atDesks = [
    ...drawn,
    ...drawnSubagents({ subagents: helpers, subagentLabel, toolLabel }),
  ];
  const [most, setMost] = useState(atDesks.length);
  if (atDesks.length > most) setMost(atDesks.length);
  const officeHeight = officeLayout(atDesks).height;
  const meetingHeight = meetingLayout(drawn).height;
  const height = Math.max(
    officeHeight,
    meetingHeight,
    ...sizesTo(atDesks, Math.max(atMost ?? 0, most)).map(
      (desks) => officeLayout(desks).height,
    ),
  );
  const office = officeLayout(atDesks, (height - officeHeight) / 2);
  const meeting = meetingLayout(drawn, (height - meetingHeight) / 2);
  const box: Box = { x: 0, y: 0, width: ROOM_WIDTH, height };
  const nowKey = now?.id ?? "";

  const doing = (who: string, tool: string | null) =>
    doingText.replace("{agent}", who).replace("{doing}", toolLabel(tool));
  const busy = [
    ...agents.flatMap((agent) => {
      const tool = working?.get(agent.id);
      return tool === undefined ? [] : [doing(agentLabel(agent), tool)];
    }),
    ...helpers.map((helper) => doing(subagentLabel(helper), helper.tool)),
  ];
  const tokens = new Intl.NumberFormat(locale, {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const filled = agents.flatMap((agent) => {
    const context = contexts[agent.id];
    return context === undefined
      ? []
      : [
          filledText
            .replace("{agent}", agentLabel(agent))
            .replace("{tokens}", tokens.format(context.tokens))
            .replace("{compactAt}", tokens.format(context.compactAt)),
        ];
  });
  const label = [
    teamText,
    ...(busy.length === 0
      ? []
      : [workingText.replace("{who}", busy.join(separator))]),
    ...(filled.length === 0
      ? []
      : [contextText.replace("{who}", filled.join(separator))]),
  ].join(" ");

  const flights = (anchors: ReadonlyMap<string, Point>) => {
    if (!isLetter(now) || reducedMotion) return null;
    const from = anchors.get(now.agent);
    return from === undefined
      ? null
      : now.toAgents.map((id) => {
          const to = anchors.get(id);
          return to === undefined ? null : (
            <MessageFlight
              key={`${now.id}-${id}`}
              from={from}
              to={to}
              room={box}
            />
          );
        });
  };
  const layers: ("meeting" | "office")[] =
    shown.leaving === null ? [scene] : [shown.leaving, scene];

  const drawing = (
    <div
      role="img"
      aria-label={label}
      css={[styles.room, styles.shape(ROOM_WIDTH, height)]}
    >
      {layers.map((layer) => (
        <div
          key={layer}
          css={[
            styles.layer,
            layer === scene && shown.leaving !== null && styles.fadeIn,
          ]}
        >
          {layer === "meeting" ? (
            <MeetingScene
              layout={meeting}
              room={box}
              board={meetingText}
              nowKey={nowKey}
              flights={layer === scene ? flights : noFlights}
            />
          ) : (
            <OfficeScene
              layout={office}
              room={box}
              board={officeText}
              nowKey={nowKey}
              flights={layer === scene ? flights : noFlights}
            />
          )}
        </div>
      ))}
    </div>
  );

  return (
    <div
      css={[
        styles.frame,
        fit &&
          styles.fit(
            `min(100%, calc(100cqb * ${String(ROOM_WIDTH / height)}))`,
          ),
      ]}
    >
      {bleed
        ? layers.map((layer) => (
            <svg
              key={layer}
              aria-hidden
              viewBox={`0 0 ${String(ROOM_WIDTH)} ${String(height)}`}
              css={[
                styles.backdrop,
                layer === scene && shown.leaving !== null && styles.fadeIn,
              ]}
            >
              <RoomBackdrop kind={layer} height={height} />
            </svg>
          ))
        : null}
      {drawing}
      {onAgent === undefined ? null : (
        <div css={styles.hits}>
          {(scene === "meeting" ? meetingHits(meeting) : officeHits(office))
            .filter(({ agent }) => !agent.subagent)
            .map(({ agent, box: hit }) => (
              <button
                key={agent.id}
                type="button"
                aria-label={openText.replace("{agent}", agent.label)}
                css={[
                  buttonReset.base,
                  a11y.focusRing,
                  styles.hit,
                  overBox(hit, box),
                ]}
                onClick={({ currentTarget }) => {
                  onAgent(agent.id, currentTarget);
                }}
              />
            ))}
        </div>
      )}
      {over == null ? null : <div css={styles.over}>{over}</div>}
    </div>
  );
}
