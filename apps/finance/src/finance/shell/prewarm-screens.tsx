"use client";

import { useEffect } from "react";
import { useReplicaStore } from "../replica/use-replica-store.ts";
import { requestIdle, runStepsWhenIdle } from "./run-steps-when-idle.ts";

/** How long the Replica must stay unchanged before the screens are warmed again. */
const QUIET_MS = 500;

function loadScreenWarmSteps() {
  return import("./screen-warm-steps.ts");
}

/**
 * Once the Replica holds data, and again each time it changes, computes the
 * screens' Replica selectors during idle time, so that the first switch to a
 * screen finds them memoised. The selectors load as a separate chunk, also
 * during idle time.
 */
export function PrewarmScreens() {
  const store = useReplicaStore();

  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stop: (() => void) | null = null;
    let warmed: unknown = null;

    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(warm, QUIET_MS);
    };
    const warm = () => {
      const { tables, loaded, bootstrapped } = store.getSnapshot();
      if (!loaded || !bootstrapped || stop || tables === warmed) return;
      warmed = tables;
      stop = requestIdle(() => {
        loadScreenWarmSteps().then(
          ({ screenWarmSteps }) => {
            if (disposed) return;
            stop = runStepsWhenIdle(screenWarmSteps(store), {
              onDone: () => {
                stop = null;
                schedule();
              },
            });
          },
          () => {
            stop = null;
          },
        );
      });
    };

    warm();
    const unsubscribe = store.subscribe(schedule);
    return () => {
      disposed = true;
      unsubscribe();
      clearTimeout(timer);
      stop?.();
    };
  }, [store]);

  return null;
}
