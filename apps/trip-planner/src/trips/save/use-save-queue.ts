import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useAddTripLocations } from "#src/places/trip-locations-provider.tsx";
import { tripApi } from "#src/trips/trip-api.ts";
import type { Trip } from "#src/trips/types.ts";
import { createSaveQueue } from "./create-save-queue.ts";
import { useOnline } from "./use-online.ts";

/**
 * The save queue of one trip, with its state and whether the browser is
 * online. Each change that the server applies refreshes the app's pages, and
 * its locations are added to the maps at once. When the browser comes back
 * online, the queue reads the newest trip.
 */
export function useSaveQueue(tripId: string, trip: Trip) {
  const router = useRouter();
  const isOnline = useOnline();
  const addLocations = useAddTripLocations();
  const [queue] = useState(() =>
    createSaveQueue({
      trip,
      // The request goes on after the user leaves the screen, and the
      // refresh then makes the other pages show the change.
      async send(ops) {
        const result = await tripApi.change(tripId, ops);
        if (result.status === "applied") {
          addLocations(result.locations);
          router.refresh();
        }
        return result;
      },
      async read() {
        const read = await tripApi.read(tripId);
        if (read) addLocations(read.locations);
        return read?.trip ?? null;
      },
    }),
  );
  const state = useSyncExternalStore(
    queue.subscribe,
    queue.getState,
    queue.getState,
  );

  useEffect(() => {
    if (isOnline) queue.sync();
  }, [isOnline, queue]);

  return { queue, state, isOnline };
}
