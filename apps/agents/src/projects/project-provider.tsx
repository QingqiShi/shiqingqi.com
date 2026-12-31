"use client";

import { createContext, use, type ReactNode } from "react";

const ProjectContext = createContext<string | null>(null);

/** Tells the client components of a page which project the page shows. */
export function ProjectProvider({
  projectId,
  children,
}: {
  projectId: string;
  children: ReactNode;
}) {
  return <ProjectContext value={projectId}>{children}</ProjectContext>;
}

export function useProjectId(): string {
  const projectId = use(ProjectContext);
  if (projectId === null) throw new Error("There is no ProjectProvider.");
  return projectId;
}
