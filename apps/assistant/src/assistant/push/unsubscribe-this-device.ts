import { assistantFetch } from "../http/assistant-fetch.ts";

/**
 * Unsubscribes this device from the morning report notification before a
 * sign-out, so that the next person who uses this browser does not get the
 * user's headlines. The browser's subscription is removed even when the
 * request to the server fails. Its endpoint then fails to deliver, and the next
 * push removes the row. It does nothing in a browser without a service worker,
 * as under `pnpm dev`.
 */
export async function unsubscribeThisDevice() {
  if (!("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  try {
    await assistantFetch("/api/push", {
      method: "DELETE",
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
  } finally {
    await subscription.unsubscribe();
  }
}
