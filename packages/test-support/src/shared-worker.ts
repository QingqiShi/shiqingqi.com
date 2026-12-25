import { AsyncLocalStorage } from "node:async_hooks";
import { afterAll, vi } from "vitest";

// The modules of Next's server replace `console.error` for the whole worker,
// and the replacement fails without this global, which a Next server sets when
// it starts.
Object.assign(globalThis, { AsyncLocalStorage });

// Test files that share a worker share its globals. So each file gives them
// back as it found them.
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
