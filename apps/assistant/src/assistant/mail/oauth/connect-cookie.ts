import { makeSignedCookie } from "@tuja/server-auth/make-signed-cookie";
import { z } from "zod";
import { OAUTH_PROVIDERS } from "./oauth-providers.ts";

/**
 * Carries the state and PKCE verifier of one OAuth connect from the start
 * route to the callback. It is `Lax` because the callback is a redirect from
 * the provider's site, and the browser does not send a `Strict` cookie on it.
 */
export const connectCookie = makeSignedCookie({
  name: "assistant_connect",
  maxAgeSeconds: 10 * 60,
  path: "/api/connect",
  sameSite: "Lax",
  schema: z.object({
    provider: z.enum(OAUTH_PROVIDERS),
    state: z.string().min(16),
    codeVerifier: z.string().min(43),
    userId: z.uuid(),
    locale: z.enum(["en", "zh"]),
  }),
});
