/**
 * When Jev gives an answer a probability below this, the answer is a guess to
 * check: it puts the bank transaction in Review, and marks the quick-add
 * field as unsure.
 */
export const REVIEW_BELOW = 0.6;
