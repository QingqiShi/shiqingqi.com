import { useSyncExternalStore } from "react";
import { clearPreferences } from "./clear-preferences";
import { deletePreference } from "./delete-preference";
import { loadPreferencesContext } from "./load-preferences-context";
import { preferenceCache } from "./preference-cache";
import { subscribePreferences } from "./subscribe-preferences";

function getPreferencesSnapshot() {
  return preferenceCache.preferences;
}

/**
 * Reads the preferences from the shared store and returns functions to remove
 * one preference or clear them all. Every write notifies all subscribers
 * through `useSyncExternalStore`, whether it comes from this hook or from
 * `useAIChat` when the AI saves a preference. So the `PreferenceTrigger` count
 * and the `PreferencePanel` list stay in sync without remounting.
 */
export function usePreferences() {
  const preferences = useSyncExternalStore(
    subscribePreferences,
    getPreferencesSnapshot,
    getPreferencesSnapshot,
  );

  async function remove(id: string) {
    try {
      await deletePreference(id);
    } catch {
      // IndexedDB may be unavailable (private browsing, quota exceeded).
      // Reload so the snapshot reflects the actual persisted state.
      await loadPreferencesContext();
    }
  }

  async function clearAll() {
    try {
      await clearPreferences();
    } catch {
      await loadPreferencesContext();
    }
  }

  return { preferences, remove, clearAll } as const;
}
