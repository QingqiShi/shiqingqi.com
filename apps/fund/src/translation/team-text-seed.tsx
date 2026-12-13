"use client";

import { createContext, use, type ReactNode } from "react";

const SeedContext = createContext<Readonly<Record<string, string>>>({});

/** Gives the team's texts on a page the translations that the server already had, from `loadTeamTextSeed`. */
export function TeamTextSeed({
  translations,
  children,
}: {
  translations: Readonly<Record<string, string>>;
  children: ReactNode;
}) {
  const outer = use(SeedContext);
  return (
    <SeedContext value={{ ...outer, ...translations }}>{children}</SeedContext>
  );
}

export function useTeamTextSeed() {
  return use(SeedContext);
}
