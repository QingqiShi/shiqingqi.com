/**
 * Bytes kept by pathname, out of the database: the private Vercel Blob
 * store on a deployment, a local folder on a development server and in
 * tests. A pathname is made only of checked parts, separated by `/`.
 */
export interface BlobStore {
  /** Keeps `bytes` at `pathname`, in place of what was there. */
  put: (pathname: string, bytes: Uint8Array) => Promise<void>;
  /** The bytes at `pathname`; null when there are none. */
  get: (pathname: string) => Promise<Uint8Array | null>;
  /** Deletes what is at each pathname; one with nothing there is no error. */
  delete: (pathnames: readonly string[]) => Promise<void>;
}
