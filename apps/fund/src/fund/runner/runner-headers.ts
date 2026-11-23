/**
 * The headers of a runner call. The runner's tool handler sets them, never
 * the model: `seat` is the seat that calls, `meeting` the meeting it is in,
 * and `request` is one id for a call and each resend of it, so that a call
 * the runner sends again after a lost answer has its effect only once.
 */
export const RUNNER_HEADERS = {
  seat: "x-fund-seat",
  meeting: "x-fund-meeting",
  request: "x-fund-request-id",
} as const;
