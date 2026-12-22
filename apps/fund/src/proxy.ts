import { keepLocalePreference } from "@tuja/i18n/keep-locale-preference";
import { NextResponse, type NextRequest } from "next/server";
import { i18nRouter } from "next-i18n-router";
import { ALLOWED_REFERER } from "#src/constants.ts";
import { i18nConfig } from "#src/i18n/i18n-config.ts";

function isAllowedDevHost(request: NextRequest, refererUrl: URL): boolean {
  // Next inlines this from `env` in next.config.js; it is empty outside
  // development.
  const allowedDevHosts =
    process.env.ALLOWED_DEV_ORIGINS?.split(",").filter(Boolean) ?? [];
  // The page calls the dev server it came from. Compare the Host header, not
  // `request.nextUrl`: in development Next builds that from its listen port.
  const host = request.headers.get("Host")?.toLowerCase();
  return (
    refererUrl.host === host && allowedDevHosts.includes(refererUrl.hostname)
  );
}

function validateReferer(request: NextRequest): NextResponse | null {
  const referer = request.headers.get("Referer") ?? "";
  if (!referer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const refererUrl = new URL(referer);
    const isLocalhost =
      refererUrl.hostname === "localhost" && refererUrl.protocol === "http:";
    const vercelUrls = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
      .filter((url): url is string => Boolean(url))
      .map((url) => `https://${url}`);
    const allowedOrigins = [...ALLOWED_REFERER, ...vercelUrls];
    const isAllowed =
      isLocalhost ||
      allowedOrigins.includes(refererUrl.origin) ||
      isAllowedDevHost(request, refererUrl);
    if (!isAllowed) {
      throw new Error("Unauthorized");
    }
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  return null;
}

// The runner and the Mac's listener are programs, not pages, so they send no
// Referer. Their handlers check the `FUND_RUNNER_SECRET` bearer token instead.
const RUNNER_PATH_PREFIX = "/api/runner/";
// Vercel Cron sends no Referer either. Each handler under this path checks
// the `CRON_SECRET` bearer token instead.
const CRON_PATH_PREFIX = "/api/cron/";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (
    pathname.startsWith(RUNNER_PATH_PREFIX) ||
    pathname.startsWith(CRON_PATH_PREFIX)
  ) {
    return NextResponse.next();
  }
  if (pathname.startsWith("/api/")) {
    return validateReferer(request) ?? NextResponse.next();
  }

  return keepLocalePreference(request, i18nRouter(request, i18nConfig));
}

export const config = {
  // Every path but the static files that the app serves. A dot in a path does
  // not make it one: a stock (`BRK.B`), a file of the team (`notes/a.md`) and
  // a view can have dots in their names.
  matcher: ["/((?!_next/|fonts/|robots\\.txt$).*)"],
};
