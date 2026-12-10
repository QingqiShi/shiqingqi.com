/**
 * The headers of a runner call. The runner's tool handler sets them, never
 * the model: `agent` is the agent that calls, `teamSession` the session it is in,
 * and `request` is one id for a call and each resend of it, so that a call
 * the runner sends again after a lost answer has its effect only once.
 * `clock` is the instant the call takes as now; only a development server
 * honours it, for the dev tools that play made-up sessions on past dates.
 */
export const RUNNER_HEADERS = {
  agent: "x-fund-agent",
  teamSession: "x-fund-team-session",
  request: "x-fund-request-id",
  clock: "x-fund-clock",
} as const;
