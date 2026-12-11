/** A blob as a listing names it. */
export interface ListedBlob {
  pathname: string;
  /** Its size in bytes, as stored (gzipped for transcripts and runner events). */
  size: number;
  etag: string;
}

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
  /** Stores `bytes` at `pathname` only when nothing is there yet. Returns the new blob's etag, or null when the pathname was taken. */
  create: (
    pathname: string,
    bytes: Uint8Array,
  ) => Promise<{ etag: string } | null>;
  /** Replaces the blob at `pathname` only while its etag is still `etag`. Returns the new etag, or null when the blob changed or is gone. */
  replace: (
    pathname: string,
    bytes: Uint8Array,
    etag: string,
  ) => Promise<{ etag: string } | null>;
  /**
   * The blob at `pathname` with its etag, read past any cache; null when
   * there is none. When its etag is still `ifNoneMatch`, `bytes` is null and
   * nothing is downloaded.
   */
  read: (
    pathname: string,
    ifNoneMatch?: string,
  ) => Promise<{ bytes: Uint8Array | null; etag: string } | null>;
  /** Every blob whose pathname starts with `prefix`, which must end with `/`. */
  list: (prefix: string) => Promise<ListedBlob[]>;
}
