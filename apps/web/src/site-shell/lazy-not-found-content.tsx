"use client";

import dynamic from "next/dynamic";

/**
 * Every page loads the code that its `not-found.tsx` boundary refers to, so
 * the boundary refers to this small file only. The 404 itself loads when a
 * boundary shows it.
 */
export const LazyNotFoundContent = dynamic(() =>
  import("./not-found-content.tsx").then((module) => module.NotFoundContent),
);
