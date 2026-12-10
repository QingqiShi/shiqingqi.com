/**
 * Removes every page that the service worker cached, so that this device
 * cannot show the user's trips or account offline. The precache stays: it
 * holds the offline page and no page of a user.
 */
export async function forgetAccountPages() {
  if (!("caches" in globalThis)) return;
  for (const name of await caches.keys()) {
    if (name.includes("precache")) continue;
    const cache = await caches.open(name);
    for (const request of await cache.keys()) {
      if (!new URL(request.url).pathname.startsWith("/_next/static/")) {
        await cache.delete(request);
      }
    }
  }
}
