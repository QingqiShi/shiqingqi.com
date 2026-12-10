import { loadPreferencesContext } from "./load-preferences-context";
import { preferenceCache } from "./preference-cache";

/**
 * Resolves with the preferences context once the preference cache is filled,
 * or once a load has settled. Starts a load when none has started. Await it
 * before reading `preferenceCache.context`.
 *
 * Concurrent callers share one load, so the first chat message can wait for
 * preferences without a second IndexedDB read.
 */
export function getPreferencesContextReady(): Promise<string | null> {
  if (preferenceCache.pendingLoad) return preferenceCache.pendingLoad;
  if (preferenceCache.loaded) return Promise.resolve(preferenceCache.context);
  return loadPreferencesContext();
}
