"use client";

import { useEffect } from "react";

/**
 * Reloads the page when the device comes online. A page that this device had
 * no copy of showed the offline page, and the reload replaces it with the
 * real page. An installed app has no reload button.
 */
export function ReloadWhenOnline() {
  useEffect(() => {
    const reload = () => {
      window.location.reload();
    };
    window.addEventListener("online", reload);
    return () => {
      window.removeEventListener("online", reload);
    };
  }, []);
  return null;
}
