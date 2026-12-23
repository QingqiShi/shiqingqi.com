/** How much of a file the model gets at once. */
export const fileLimits = {
  /** A text up to this long is whole in the message. Of a longer one the message has the first `previewChars`. */
  inlineTextChars: 20_000,
  previewChars: 2000,
  /** A PDF with up to this many pages is whole in the message. A longer one is read by pages. */
  inlinePdfPages: 10,
  /** The most that one read gives. */
  maxReadChars: 20_000,
  maxReadPages: 20,
} as const;
