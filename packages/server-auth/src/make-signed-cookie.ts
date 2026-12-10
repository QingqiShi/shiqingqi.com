import type { z } from "zod";
import { makeSigner } from "./make-signer.ts";
import { serializeCookie } from "./serialize-cookie.ts";

export function makeSignedCookie<T>({
  name,
  maxAgeSeconds,
  schema,
  path = "/api/auth",
  sameSite = "Strict",
}: {
  name: string;
  maxAgeSeconds: number;
  schema: z.ZodType<T>;
  path?: string;
  /** `Lax` for a cookie that must come back on a redirect from another site. */
  sameSite?: "Lax" | "Strict";
}) {
  return {
    name,
    ...makeSigner({ purpose: name, schema, maxAgeSeconds }),
    serialize(value: string, secure: boolean): string {
      return serializeCookie(name, value, {
        maxAgeSeconds,
        path,
        secure,
        sameSite,
      });
    },
    clear(secure: boolean): string {
      return serializeCookie(name, "", {
        maxAgeSeconds: 0,
        path,
        secure,
        sameSite,
      });
    },
  };
}
