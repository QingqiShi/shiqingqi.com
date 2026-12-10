import "server-only";

const API = "https://places.googleapis.com/v1";
const REQUEST_TIME_LIMIT_MS = 8_000;

// Each field mask decides the SKU of a request. `places.id` alone is Text
// Search Essentials (IDs Only), which is free; any other field makes it Pro.
const SEARCH_FIELDS = "places.id";
// Place Details Essentials. `displayName` or `primaryType` would make it Pro.
const DETAILS_FIELDS = "location";
const DETAILS_WITH_ADDRESS_FIELDS = "location,formattedAddress";

export interface PlaceDetails {
  lat: number;
  lng: number;
  /** Only when requested. Google does not allow storing it. */
  formattedAddress?: string;
}

/**
 * A client for Google's Places API (New), using the server's key. It throws
 * when Google does not answer a request, or answers with an error.
 */
export interface GooglePlaces {
  /** The id of the first place that the text finds, or null when it finds none. */
  searchId: (query: string) => Promise<string | null>;
  /** Where the place is, or null when Google no longer knows the id. */
  details: (
    placeId: string,
    options: { withAddress: boolean; language: string },
  ) => Promise<PlaceDetails | null>;
}

interface SearchAnswer {
  places?: { id?: string }[];
}

interface DetailsAnswer {
  location?: { latitude?: number; longitude?: number };
  formattedAddress?: string;
}

export function googlePlaces(
  key: string,
  fetchFrom: typeof fetch = fetch,
): GooglePlaces {
  async function request(url: string, fieldMask: string, init: RequestInit) {
    const headers = new Headers(init.headers);
    headers.set("X-Goog-Api-Key", key);
    headers.set("X-Goog-FieldMask", fieldMask);
    return fetchFrom(url, {
      ...init,
      headers,
      signal: AbortSignal.timeout(REQUEST_TIME_LIMIT_MS),
    });
  }

  return {
    async searchId(query) {
      const response = await request(
        `${API}/places:searchText`,
        SEARCH_FIELDS,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ textQuery: query, pageSize: 1 }),
        },
      );
      if (!response.ok) {
        throw new Error(`Text Search answered ${String(response.status)}.`);
      }
      const answer = (await response.json()) as SearchAnswer;
      return answer.places?.at(0)?.id ?? null;
    },

    async details(placeId, { withAddress, language }) {
      const url = new URL(`${API}/places/${encodeURIComponent(placeId)}`);
      url.searchParams.set("languageCode", language);
      const response = await request(
        url.toString(),
        withAddress ? DETAILS_WITH_ADDRESS_FIELDS : DETAILS_FIELDS,
        { method: "GET" },
      );
      if (response.status === 404) return null;
      if (!response.ok) {
        throw new Error(`Place Details answered ${String(response.status)}.`);
      }
      const answer = (await response.json()) as DetailsAnswer;
      const lat = answer.location?.latitude;
      const lng = answer.location?.longitude;
      if (lat === undefined || lng === undefined) return null;
      return {
        lat,
        lng,
        ...(withAddress &&
          answer.formattedAddress !== undefined && {
            formattedAddress: answer.formattedAddress,
          }),
      };
    },
  };
}

/** The client that uses `TRIPS_GOOGLE_PLACES_KEY`, or null when the key is not set, as in local development and tests. */
export function getGooglePlaces(): GooglePlaces | null {
  const key = process.env.TRIPS_GOOGLE_PLACES_KEY;
  return key ? googlePlaces(key) : null;
}
