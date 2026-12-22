"use client";

import { normalizePath } from "@tuja/i18n/normalize-path";
import { usePathname, useSearchParams } from "next/navigation";
import { createContext, use, useState } from "react";
import { nextTrail, type Trail, type TrailPage } from "./next-trail.ts";

function usePage(): TrailPage {
  const query = useSearchParams().toString();
  return {
    path: normalizePath(usePathname()),
    search: query === "" ? "" : `?${query}`,
  };
}

/** Follows the visitor from page to page. Only the frame of the pages calls it, because it stays while they change. */
export function useTrailOfVisit(): Trail {
  const page = usePage();
  const [trail, setTrail] = useState(() => nextTrail(null, page));
  const last = trail.at(-1);
  if (last?.path === page.path && last.search === page.search) return trail;
  const next = nextTrail(trail, page);
  setTrail(next);
  return next;
}

const TrailContext = createContext<Trail | null>(null);

export const TrailProvider = TrailContext.Provider;

export function useTrail(): Trail {
  const trail = use(TrailContext);
  if (trail === null) throw new Error("useTrail needs the AppFrame above it");
  return trail;
}
