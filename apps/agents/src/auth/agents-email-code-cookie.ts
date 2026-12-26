import { makeEmailCodeCookie } from "@tuja/server-auth/make-email-code-cookie";

export const agentsEmailCodeCookie = makeEmailCodeCookie("agents_email_code");
