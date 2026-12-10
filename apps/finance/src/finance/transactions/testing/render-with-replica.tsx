import { PortalTargetProvider } from "@tuja/ui/components/portal-target-provider";
import {
  AppRouterContext,
  type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import { render } from "#src/testing/test-utils.tsx";
import type { FinanceRuntime } from "../../replica/create-finance-runtime.ts";
import { FinanceToastProvider } from "../../shell/finance-toast-provider.tsx";
import { FinanceRuntimeTestProvider } from "./finance-runtime-test-provider.tsx";

/**
 * Gives `children` the path and the query of `window.location`, and follows
 * each change of the history entry, as the router of Next does.
 */
function BrowserLocation({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState(() => ({
    pathname: window.location.pathname,
    search: window.location.search,
  }));
  useEffect(() => {
    const sync = () => {
      setLocation({
        pathname: window.location.pathname,
        search: window.location.search,
      });
    };
    const push = window.history.pushState.bind(window.history);
    const replace = window.history.replaceState.bind(window.history);
    window.history.pushState = (...args) => {
      push(...args);
      sync();
    };
    window.history.replaceState = (...args) => {
      replace(...args);
      sync();
    };
    window.addEventListener("popstate", sync);
    return () => {
      Reflect.deleteProperty(window.history, "pushState");
      Reflect.deleteProperty(window.history, "replaceState");
      window.removeEventListener("popstate", sync);
    };
  }, []);
  return (
    <PathnameContext value={location.pathname}>
      <SearchParamsContext value={new URLSearchParams(location.search)}>
        {children}
      </SearchParamsContext>
    </PathnameContext>
  );
}

/**
 * Renders `ui` inside the Finance providers, signed in as Alex unless
 * `memberId` is given. The page is at `pathname` with the query `search`
 * when they are given. With `followsHistory`, it is at `window.location` and
 * follows changes to the history. `pushed` records the router's navigations.
 */
export function renderWithReplica(
  runtime: FinanceRuntime,
  ui: ReactElement,
  {
    memberId,
    pathname,
    search = "",
    followsHistory = false,
  }: {
    memberId?: string;
    pathname?: string;
    search?: string;
    followsHistory?: boolean;
  } = {},
) {
  const pushed: string[] = [];
  const record = (href: string) => {
    pushed.push(href);
  };
  const router: AppRouterInstance = {
    back: () => undefined,
    forward: () => undefined,
    refresh: () => undefined,
    push: record,
    replace: record,
    prefetch: () => undefined,
    bfcacheId: "test",
  };
  const providers = (
    <FinanceRuntimeTestProvider runtime={runtime} memberId={memberId}>
      <PortalTargetProvider>
        <FinanceToastProvider>{ui}</FinanceToastProvider>
      </PortalTargetProvider>
    </FinanceRuntimeTestProvider>
  );
  const result = render(
    <AppRouterContext value={router}>
      {followsHistory ? (
        <BrowserLocation>{providers}</BrowserLocation>
      ) : pathname === undefined ? (
        providers
      ) : (
        <PathnameContext value={pathname}>
          <SearchParamsContext value={new URLSearchParams(search)}>
            {providers}
          </SearchParamsContext>
        </PathnameContext>
      )}
    </AppRouterContext>,
  );
  return { ...result, pushed };
}
