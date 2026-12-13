"use client";

import { useTeamText } from "./use-team-texts.ts";

/** A plain text that the team wrote, in Chinese on a Chinese page. */
export function TeamText({ children }: { children: string }) {
  return useTeamText(children).text;
}
