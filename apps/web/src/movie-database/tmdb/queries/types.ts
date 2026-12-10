import type * as tmdbClientFunctions from "#src/_generated/tmdb-client-functions.ts";

/**
 * The TMDB functions a query calls. The client functions are the default; a
 * server prefetch passes the server functions, which have the same signatures.
 */
export type TmdbFunctions = typeof tmdbClientFunctions;

/** Identifies one Media (a movie or a TV show) for the queries that read a single record. */
export interface MediaDetailsParams {
  type: "movie" | "tv";
  id: string;
  language?: string;
}

/** Identifies one Person for the queries that read a single record. */
export interface PersonDetailsParams {
  id: string;
  language?: string;
}
