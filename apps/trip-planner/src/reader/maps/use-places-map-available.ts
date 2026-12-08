import { useOnline } from "#src/trips/save/use-online.ts";
import { googleMapsEnabled } from "./constants.ts";
import { useGoogleMapsFailed } from "./load-google-maps.ts";

/** Whether a Google map can draw here now. */
export function usePlacesMapAvailable() {
  const online = useOnline();
  const failed = useGoogleMapsFailed();
  return googleMapsEnabled && online && !failed;
}
