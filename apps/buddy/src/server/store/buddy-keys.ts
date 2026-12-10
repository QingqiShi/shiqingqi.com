/**
 * Every Redis key of Buddy's pet data. Each key has one writer:
 * - The Mac registry writes `macKey`, `accountMacs` and `publicAccount` after
 *   a change in Postgres: a Mac's connect or removal, the owner's visibility
 *   toggle, or the daily cron.
 * - Only the Mac's own signed uploads write `macSnapshot`.
 * - Only the care route writes `careWatered` and `carePatted`, with INCRBY,
 *   which adds and needs no compare-and-set. The daily cron also adds to them,
 *   only to restore a lost count.
 * A read merges the snapshots.
 */
export const buddyKeys = {
  /** The signed `MacKey` of a connected Mac. */
  macKey: (macId: string) => `buddy:mac:${macId}:key`,
  /** The Mac's newest upload, its days merged with every upload before. */
  macSnapshot: (macId: string) => `buddy:mac:${macId}:snapshot`,
  /** The account id, only while the account's page is public. */
  publicAccount: (publicId: string) => `buddy:user:${publicId}:public`,
  /** Every Mac of the account that was not removed, also one that stopped uploading. */
  accountMacs: (publicId: string) => `buddy:user:${publicId}:macs`,
  /** How often the page's viewers, and its owner there, watered the pet. */
  careWatered: (publicId: string) => `buddy:user:${publicId}:care:watered`,
  /**
   * What `careWatered` was called before the rename. Nothing writes it now; a
   * read adds it to `careWatered`, so that no count is lost.
   */
  legacyCareFed: (publicId: string) => `buddy:user:${publicId}:care:fed`,
  /** How often the page's viewers, and its owner there, patted the pet. */
  carePatted: (publicId: string) => `buddy:user:${publicId}:care:patted`,
};
