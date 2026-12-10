/**
 * The headers of a runner call. The runner's tool handler sets them, never
 * the model. `agent` is the agent that makes the call, and `teamSession` is
 * the team session it is in. `request` is one id that a call and each resend
 * of it share, so that a call that the runner sends again after it lost the
 * answer takes effect only once. `clock` is the instant that the call treats
 * as now. Only a development server honours it, for the dev tools that play
 * made-up sessions on past dates.
 */
export const RUNNER_HEADERS = {
  agent: "x-fund-agent",
  teamSession: "x-fund-team-session",
  request: "x-fund-request-id",
  clock: "x-fund-clock",
} as const;
