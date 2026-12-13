/**
 * The body that the runner stores for an entry of each kind when the agent
 * gave no text. The words are the runner's, not the agent's, and the site
 * shows them that way (`session-chat.tsx`).
 */
export const EMPTY_BODY = {
  said: "(no statement)",
  private_message: "(no private message)",
  report: "(wrote nothing)",
  note: "(no note)",
  hand: "Raised a hand.",
  hand_down: "Lowered a hand.",
  meeting_start: "Opened the meeting.",
  meeting_end: "Ended the meeting.",
} as const;

const EMPTY_BODIES = new Set<string>(Object.values(EMPTY_BODY));

/** Whether the body is one that the runner stored because the agent gave no text. */
export function isEmptyBody(body: string): boolean {
  return EMPTY_BODIES.has(body);
}
