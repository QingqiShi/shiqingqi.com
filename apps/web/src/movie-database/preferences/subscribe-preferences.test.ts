import { describe, expect, it } from "vitest";
import { loadPreferencesContext } from "./load-preferences-context";
import { subscribePreferences } from "./subscribe-preferences";

describe("subscribePreferences", () => {
  // Subscribing lets readers (`usePreferences` in `PreferenceManager`) see what
  // writers store (the AI's `save_preference` tool call, through
  // `mergePreferences`). Without it, the panel's count dot and list stay stale
  // until the component remounts. This test checks that a finished load
  // notifies every subscriber.

  it("notifies every active subscriber when a load completes", async () => {
    // Settle the cache first. The first subscriber on an unloaded cache starts
    // its own lazy load, and that load's notification would be counted too.
    await loadPreferencesContext();

    let aCount = 0;
    let bCount = 0;
    const unsubscribeA = subscribePreferences(() => {
      aCount += 1;
    });
    const unsubscribeB = subscribePreferences(() => {
      bCount += 1;
    });

    try {
      // After mergePreferences, deletePreference or clearPreferences, a writer
      // reloads the shared cache, and every `usePreferences` subscriber
      // re-renders. Before the fix, a preference saved by the AI never reached
      // PreferenceTrigger or PreferencePanel.
      await loadPreferencesContext();

      expect(aCount).toBe(1);
      expect(bCount).toBe(1);
    } finally {
      unsubscribeA();
      unsubscribeB();
    }
  });
});
