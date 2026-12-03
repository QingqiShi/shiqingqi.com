import { useSyncExternalStore } from "react";
import { GOOGLE_MAPS_KEY } from "./constants.ts";

declare global {
  interface Window {
    gm_authFailure?: () => void;
    __tripsGoogleMapsReady?: () => void;
  }
}

/**
 * `refused` is for good: Google turned the key down. A failed load is tried
 * again once the browser is back online.
 */
let failure: "failed" | "refused" | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function setFailure(next: typeof failure) {
  failure = next;
  for (const listener of listeners) listener();
}

function apiLanguage() {
  return document.documentElement.lang.startsWith("zh") ? "zh-CN" : "en";
}

/**
 * Loads the Maps JavaScript API once per page, in the language of the page,
 * the way Google's dynamic bootstrap does: after this resolves,
 * `importLibrary` loads each library. After a failed load, calls fail at once
 * until the browser comes back online, so that the requests after a failure
 * do not each load the script again.
 */
export function loadGoogleMaps(): Promise<void> {
  if (failure) {
    return Promise.reject(new Error(`Google Maps ${failure}.`));
  }
  loading ??= new Promise<void>((resolve, reject) => {
    // Google calls this global, and nothing else, when the key is refused.
    // The map then draws its own error box, so no map of ours may show.
    window.gm_authFailure = () => {
      setFailure("refused");
    };
    window.__tripsGoogleMapsReady = () => {
      resolve();
    };
    const params = new URLSearchParams({
      key: GOOGLE_MAPS_KEY ?? "",
      v: "weekly",
      loading: "async",
      language: apiLanguage(),
      callback: "__tripsGoogleMapsReady",
    });
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
    script.async = true;
    script.addEventListener("error", () => {
      script.remove();
      loading = null;
      setFailure("failed");
      window.addEventListener(
        "online",
        () => {
          if (failure === "failed") setFailure(null);
        },
        { once: true },
      );
      reject(new Error("The Google Maps JavaScript API could not load."));
    });
    document.head.append(script);
  });
  return loading;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether the Maps JavaScript API failed to load or refused the key. */
export function useGoogleMapsFailed() {
  return useSyncExternalStore(
    subscribe,
    () => failure !== null,
    () => false,
  );
}
