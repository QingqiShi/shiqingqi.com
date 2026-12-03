import { useEffectEvent, useLayoutEffect } from "react";
import { useOnline } from "#src/trips/save/use-online.ts";
import { googleMapsEnabled } from "./constants.ts";
import { useGoogleMapsFailed } from "./load-google-maps.ts";
import {
  requestPlaceLookups,
  usePlaceStatusOf,
} from "./request-place-lookups.ts";
import type { PinSource } from "./trip-pin-sources.ts";
import { useLatch } from "./use-latch.ts";

/** Whether a Google map can draw here now. */
export function usePlacesMapAvailable() {
  const online = useOnline();
  const failed = useGoogleMapsFailed();
  return googleMapsEnabled && online && !failed;
}

/**
 * Where Google is with each place, and asks it for those of `sources`, in
 * their order. The answers that this browser keeps come before the paint.
 * `isSettled` stays true once every place had its answer.
 */
export function usePlaceLookups(sources: PinSource[], isWanted: boolean) {
  const statusOf = usePlaceStatusOf();
  const queries = [...new Set(sources.map((source) => source.query))];
  const queryKey = queries.join("\n");
  const lookUp = useEffectEvent(() => {
    requestPlaceLookups(queries);
  });
  useLayoutEffect(() => {
    if (isWanted) lookUp();
  }, [isWanted, queryKey]);
  const isSettled = useLatch(
    queries.every((query) => statusOf(query).kind !== "pending"),
  );
  return { statusOf, isSettled };
}
