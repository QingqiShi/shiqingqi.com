import { EMBED_BASE, GOOGLE_MAPS_KEY } from "./constants";

/** Embed-API URL that previews a single place. */
export function googleMapsEmbedPlaceUrl(query: string) {
  const params = new URLSearchParams({ key: GOOGLE_MAPS_KEY ?? "", q: query });
  return `${EMBED_BASE}/place?${params.toString()}`;
}
