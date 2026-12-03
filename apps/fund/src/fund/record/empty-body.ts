/**
 * The body that the runner stores for an entry of each kind when the seat
 * gave no text. These are the program's words, not the seat's: the site
 * shows them as such (`session-chat.tsx`).
 */
export const EMPTY_BODY = {
  said: "(no statement)",
  message: "(no message)",
  note: "(no note)",
  hand: "Raised a hand.",
  hand_down: "Lowered a hand.",
} as const;
