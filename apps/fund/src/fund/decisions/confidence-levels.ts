/** How sure the portfolio manager is of its own judgement. The descriptions of the tools that write a case or a view say what each level means. */
export const CONFIDENCE_LEVELS = ["low", "medium", "high"] as const;

export type Confidence = (typeof CONFIDENCE_LEVELS)[number];
