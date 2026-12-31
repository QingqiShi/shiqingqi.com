import { json } from "#src/auth/signed-in-route.ts";

/** The answers for what the user may not use and for a conversation that a turn holds. */
export const refusals = {
  notFound: () => json({ error: "not_found" }, 404),
  busy: () => json({ error: "busy" }, 409),
};
