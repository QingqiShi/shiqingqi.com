/**
 * Stores bytes by pathname, outside the database: the private Vercel Blob
 * store on a deployment, a local folder on a development server and in
 * tests. A pathname is made of parts separated by `/`, and each part must
 * pass `checkPathname`.
 */
export interface BlobStore {
  /** Stores `bytes` at `pathname`, replacing what was there. */
  put: (pathname: string, bytes: Uint8Array) => Promise<void>;
  /** The bytes at `pathname`; null when there are none. */
  get: (pathname: string) => Promise<Uint8Array | null>;
  /** Deletes what is at each pathname. A pathname with nothing there is not an error. */
  delete: (pathnames: readonly string[]) => Promise<void>;
}
