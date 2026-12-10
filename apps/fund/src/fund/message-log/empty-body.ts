/**
 * The body that the runner stores for an entry of each kind when the agent
 * gave no text. These are the program's words, not the agent's: the site
 * shows them as such (`session-chat.tsx`).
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
