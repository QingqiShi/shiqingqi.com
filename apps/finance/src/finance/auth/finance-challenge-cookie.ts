import { authChallenges } from "@tuja/server-auth/auth-challenges";
import { makeSignedCookie } from "@tuja/server-auth/make-signed-cookie";
import { z } from "zod";

export const financeChallengeCookie = makeSignedCookie({
  name: "finance_challenge",
  maxAgeSeconds: 5 * 60,
  schema: z.discriminatedUnion("purpose", [
    authChallenges.signIn,
    authChallenges.signUp,
    authChallenges.addPasskey,
    authChallenges.recovery,
  ]),
});
