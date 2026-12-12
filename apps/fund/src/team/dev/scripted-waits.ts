import type { Received } from "./check-message-log.ts";

/** What the scripted portfolio manager shares across a runner process: its turns, the marks it waits for, and the stop. */
export interface ScriptedProcess {
  processIndex: number;
  day: number;
  turns: Received[];
  flags: Set<string>;
  stoppedAt: number | undefined;
  /** Each tool call and each closing text takes seconds, as a person's would. */
  slow: boolean;
}

/** Stops a scripted runner process on purpose, so that the next runner process resumes it. */
export class ScriptedStop extends Error {}

/** A number of 0 to 999 that is the same for an agent in every runner process. */
function agentNumber(agentId: string): number {
  let n = 0;
  for (const char of agentId) n = (n * 31 + char.charCodeAt(0)) % 1000;
  return n;
}

/** How a scripted agent waits: for what another does, and between its steps. */
export function scriptedWaits(now: () => ScriptedProcess): {
  until: (holds: () => boolean, what: string) => Promise<void>;
  pause: (agentId: string, before: "tool" | "close") => Promise<void>;
} {
  const sleep = async (ms: number) => {
    const until = Date.now() + ms;
    for (;;) {
      if (now().stoppedAt !== undefined) throw new ScriptedStop("stopped");
      const left = until - Date.now();
      if (left <= 0) return;
      await new Promise((resolve) => setTimeout(resolve, Math.min(left, 25)));
    }
  };

  /** Waits for `holds`; throws when the runner process stops or it takes too long. */
  const until = async (holds: () => boolean, what: string) => {
    const limit = Date.now() + (now().slow ? 600_000 : 60_000);
    while (!holds()) {
      if (now().stoppedAt !== undefined) throw new ScriptedStop("stopped");
      if (Date.now() > limit) {
        throw new Error(`A scripted agent waited too long for: ${what}.`);
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };

  /** A pause before a tool call or before the closing text. */
  const pause = (agentId: string, before: "tool" | "close") => {
    const n = agentNumber(agentId);
    if (now().slow) {
      return sleep(before === "tool" ? 1000 + (n % 2000) : 2500 + (n % 2500));
    }
    return sleep(before === "tool" ? 5 + (n % 20) : 20 + (n % 30));
  };

  return { until, pause };
}
