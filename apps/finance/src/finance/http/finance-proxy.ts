import { signInPath } from "@tuja/server-auth/sign-in-path";
import { NextResponse, type NextRequest } from "next/server";
import { financeSessionCookie } from "../auth/finance-session-cookie.ts";
import { isFinanceConfigured } from "../db/is-finance-configured.ts";
import { FINANCE_PATH_HEADER, FINANCE_SHELL_HEADER } from "./constants.ts";

const OVERRIDE_HEADERS = "x-middleware-override-headers";

/** Adds a request header to a response that another router made, the way `NextResponse.next({ request })` does. */
function setRequestHeader(response: NextResponse, name: string, value: string) {
  const overrides = response.headers.get(OVERRIDE_HEADERS);
  if (overrides === null) return;
  const names = overrides.split(",").filter(Boolean);
  if (!names.includes(name)) names.push(name);
  response.headers.set(OVERRIDE_HEADERS, names.join(","));
  response.headers.set(`x-middleware-request-${name}`, value);
}

const OPEN_PATH =
  /^(?:\/zh)?\/(?:sign-in|sign-up|welcome|invite|recover|verify-email)(?:\/|$)/;

/** `pathname` without its locale prefix: `/zh/reports` is `/reports`, and `/zh` is `/`. */
function withoutLocale(pathname: string) {
  return pathname.replace(/^\/zh(?=\/|$)/, "") || "/";
}

/**
 * Guards the Finance pages that need a session. A visitor with no session
 * cookie goes to sign-in, with the page as `next`. For a visitor with a
 * cookie, the response gets `x-finance-shell: 1` and the request gets the
 * page as `x-finance-path`. The layout still checks the session itself,
 * because the cookie can be stale. It then uses `x-finance-path` as `next`.
 */
export function financeProxy(
  request: NextRequest,
  response: NextResponse,
): NextResponse {
  const { pathname, search } = request.nextUrl;
  if (OPEN_PATH.test(pathname)) {
    return response;
  }
  if (response.status >= 300 && response.status < 400) return response;
  if (!request.cookies.has(financeSessionCookie.name)) {
    if (!isFinanceConfigured()) return response;
    const locale =
      pathname.startsWith("/zh/") || pathname === "/zh" ? "zh" : "en";
    const nextPath = `${withoutLocale(pathname)}${search}`;
    return NextResponse.redirect(
      new URL(signInPath(locale, nextPath), request.url),
    );
  }
  response.headers.set(FINANCE_SHELL_HEADER, "1");
  setRequestHeader(
    response,
    FINANCE_PATH_HEADER,
    `${withoutLocale(pathname)}${search}`,
  );
  return response;
}
