import { act, renderHook } from "@testing-library/react";
import { useTheme } from "@tuja/ui/hooks/use-theme";

/**
 * Removes the stored Theme and the copy that `useTheme` keeps in memory, as if
 * another tab had cleared it. The next render then reads only localStorage.
 */
export function resetTheme() {
  const { unmount } = renderHook(() => useTheme());
  act(() => {
    localStorage.removeItem("theme");
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "theme",
        newValue: null,
        storageArea: localStorage,
      }),
    );
  });
  unmount();
}
