import { selectAnalyticsIndex } from "../analytics/select-analytics-index.ts";
import type { ReplicaStore } from "../replica/create-replica-store.ts";
import { supportedTimeZones } from "../settings/supported-time-zones.ts";
import { timeZoneOptions } from "../settings/time-zone-options.ts";
import { selectEntriesByTransaction } from "../store/select-entries-by-transaction.ts";
import { selectTagIdsByTransaction } from "../store/select-tag-ids-by-transaction.ts";
import { selectTransactionsByDateDesc } from "../store/select-transactions-by-date-desc.ts";
import { selectQueueCounts } from "../transactions/select-queue-counts.ts";
import { selectTransactionLookups } from "../transactions/select-transaction-lookups.ts";

/** Creating this many `Intl.DateTimeFormat`s takes about 4 ms on a laptop and a few times longer on a phone. */
const ZONES_PER_STEP = 30;

let zoneFormatsWarmed = false;

/** Creates the offset formats of every time zone for the Household settings, `ZONES_PER_STEP` per step, once per page load. */
function timeZoneSteps(): (() => void)[] {
  if (zoneFormatsWarmed) return [];
  zoneFormatsWarmed = true;
  const zones = supportedTimeZones();
  const steps: (() => void)[] = [];
  for (let at = 0; at < zones.length; at += ZONES_PER_STEP) {
    const some = zones.slice(at, at + ZONES_PER_STEP);
    steps.push(() => {
      timeZoneOptions("UTC", some);
    });
  }
  return steps;
}

/**
 * The work that the Transactions, Analytics and Settings screens would
 * otherwise do on first open, split into short steps: the Replica selectors
 * they read (each step reads the newest snapshot, which fills the selector's
 * memo) and the time zone formats.
 */
export function screenWarmSteps(store: ReplicaStore): (() => void)[] {
  return [
    () => {
      selectTransactionsByDateDesc(store.getSnapshot());
    },
    () => {
      selectEntriesByTransaction(store.getSnapshot());
    },
    () => {
      selectTagIdsByTransaction(store.getSnapshot());
    },
    () => {
      selectTransactionLookups(store.getSnapshot());
    },
    () => {
      selectQueueCounts(store.getSnapshot());
    },
    () => {
      selectAnalyticsIndex(store.getSnapshot());
    },
    ...timeZoneSteps(),
  ];
}
