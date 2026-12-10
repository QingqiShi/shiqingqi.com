"use client";

import dynamic from "next/dynamic";

/**
 * The new-Transaction sheet that the Add action and the `n` key open
 * (`?new=`), over a screen with no Transaction editor of its own, such as
 * Analytics. The editor loads after the screen. Render it outside a
 * `NavigationSplitView`.
 */
export const NewTransactionSheet = dynamic(
  () =>
    import("../editor/use-transaction-task.tsx").then(
      (mod) => mod.NewTransactionTask,
    ),
  { ssr: false },
);
