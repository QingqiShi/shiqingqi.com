import { z } from "zod";
import {
  exchangeRateKey,
  type ExchangeRateRow,
} from "../exchange-rates/exchange-rate-row-schema.ts";
import { SYNC_TABLE_NAMES, type SyncTableName } from "../sync/row-schemas.ts";
import { emptyReplicaTables } from "./empty-replica-tables.ts";
import { rowKey } from "./row-key.ts";
import type {
  OutboxEntry,
  ReplicaExchangeRates,
  ReplicaMeta,
  ReplicaPersistence,
  ReplicaTables,
  ReplicaWrite,
} from "./types.ts";
import { upgradeStoredOutboxEntry } from "./upgrade-stored-outbox-entry.ts";

// Older devices keep the unused stores `reports` and `monthTotals`. Do not
// raise the version to remove them, because the upgrade also deletes the
// Outbox.
const DB_VERSION = 1;
const RETIRED_MONTH_TOTALS_STORE = "monthTotals";
const META_STORE = "meta";
const OUTBOX_STORE = "outbox";
// The global exchange rates use the store of the old synced table
// "fxRates". Every database on a device already has this store, so there is
// no need for a new DB_VERSION, which would delete the Outbox.
const EXCHANGE_RATE_STORE = "fxRates";
const META_KEY = "meta";
// Two synced tables were renamed. A device keeps the stores it created under
// the old names, because a new DB_VERSION would delete the Outbox.
const LEGACY_STORE_NAMES: Partial<Record<SyncTableName, string>> = {
  recurringRules: "rules",
  dailyBalances: "accountBalanceDays",
};

function storeOf(table: SyncTableName) {
  return LEGACY_STORE_NAMES[table] ?? table;
}

const SYNC_STORE_NAMES = SYNC_TABLE_NAMES.map(storeOf);

export function replicaDbName(householdId: string) {
  return `finance-replica-${householdId}`;
}

const DELETE_BLOCKED_TIMEOUT_MS = 5000;

/**
 * Deletes the Household's Replica database. Close this tab's connection
 * first: a connection in another tab closes on `versionchange`. Rejects when
 * IndexedDB fails, or when a connection still blocks the delete after the
 * timeout.
 */
export function deleteReplicaDb(
  householdId: string,
  blockedTimeoutMs = DELETE_BLOCKED_TIMEOUT_MS,
) {
  return new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const request = indexedDB.deleteDatabase(replicaDbName(householdId));
    request.onsuccess = () => {
      clearTimeout(timer);
      resolve();
    };
    request.onerror = () => {
      clearTimeout(timer);
      reject(
        request.error ?? new Error("The Replica database was not deleted"),
      );
    };
    request.onblocked = () => {
      timer ??= setTimeout(() => {
        reject(new Error("Another connection blocks the Replica delete"));
      }, blockedTimeoutMs);
    };
  });
}

function promisify<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("IndexedDB request failed"));
    };
  });
}

function completion(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => {
      resolve();
    };
    transaction.onerror = () => {
      reject(transaction.error ?? new Error("IndexedDB write failed"));
    };
    transaction.onabort = () => {
      reject(transaction.error ?? new Error("IndexedDB write aborted"));
    };
  });
}

/** Removes the rows of the retired `monthTotals` store, which older devices keep. A failure does not stop the open. */
async function clearRetiredStores(db: IDBDatabase) {
  if (!db.objectStoreNames.contains(RETIRED_MONTH_TOTALS_STORE)) return;
  try {
    const transaction = db.transaction(RETIRED_MONTH_TOTALS_STORE, "readwrite");
    const done = completion(transaction);
    transaction.objectStore(RETIRED_MONTH_TOTALS_STORE).clear();
    await done;
  } catch {
    return;
  }
}

function openDb(name: string, onClose: () => void, onDeleted: () => void) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of [...db.objectStoreNames]) db.deleteObjectStore(store);
      for (const store of SYNC_STORE_NAMES) db.createObjectStore(store);
      db.createObjectStore(EXCHANGE_RATE_STORE);
      db.createObjectStore(META_STORE);
      db.createObjectStore(OUTBOX_STORE, {
        keyPath: "mutation.id",
      }).createIndex("seq", "seq");
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = (event) => {
        db.close();
        onClose();
        if (event.newVersion === null) onDeleted();
      };
      db.onclose = onClose;
      void clearRetiredStores(db).then(() => {
        resolve(db);
      });
    };
    request.onerror = () => {
      reject(request.error ?? new Error("Failed to open IndexedDB"));
    };
  });
}

/** The stores a write touches; a write that leaves the outbox alone does not wait for an outbox write. */
function scopeOf(batch: ReplicaWrite) {
  const stores: string[] = [];
  if (batch.clearTables || batch.tables) stores.push(...SYNC_STORE_NAMES);
  if (batch.exchangeRates) stores.push(EXCHANGE_RATE_STORE);
  if (batch.meta) stores.push(META_STORE);
  if (batch.outboxPut?.length || batch.outboxDelete?.length) {
    stores.push(OUTBOX_STORE);
  }
  return stores;
}

function isStoredRow(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function isStoredMeta(value: unknown): value is ReplicaMeta {
  return typeof value === "object" && value !== null && "clientId" in value;
}

function isStoredOutboxEntry(value: unknown): value is OutboxEntry {
  return typeof value === "object" && value !== null && "mutation" in value;
}

const storedExchangeRateSchema = z.object({
  base: z.string(),
  quote: z.string(),
  on: z.string(),
  rate: z.number().positive(),
  source: z.unknown(),
});

/** A stored rate; rows from before the global rates came with another `source`, and count as the Household's own. */
function storedExchangeRate(value: unknown): ExchangeRateRow | null {
  const parsed = storedExchangeRateSchema.safeParse(value);
  if (!parsed.success) return null;
  const { source, ...rate } = parsed.data;
  return { ...rate, source: source === "ecb" ? "ecb" : "household" };
}

async function readExchangeRates(
  transaction: IDBTransaction,
): Promise<ReplicaExchangeRates> {
  const values = await promisify<unknown[]>(
    transaction.objectStore(EXCHANGE_RATE_STORE).getAll(),
  );
  const rates = new Map<string, ExchangeRateRow>();
  for (const value of values) {
    const rate = storedExchangeRate(value);
    if (rate) rates.set(exchangeRateKey(rate), rate);
  }
  return rates;
}

type WritableTables = {
  -readonly [Table in keyof ReplicaTables]: ReplicaTables[Table];
};

async function readTable(
  transaction: IDBTransaction,
  table: SyncTableName,
  into: WritableTables,
) {
  const store = transaction.objectStore(storeOf(table));
  const [keys, values] = await Promise.all([
    promisify(store.getAllKeys()),
    promisify<unknown[]>(store.getAll()),
  ]);
  const map = new Map<string, object>();
  values.forEach((value, index) => {
    const key = keys[index];
    if (typeof key === "string" && isStoredRow(value)) {
      map.set(key, value);
    }
  });
  Object.assign(into, { [table]: map });
}

/**
 * The Replica on disk: one IndexedDB database per Household, one object
 * store per synced table keyed by row key, plus the exchange rates, `meta`
 * and the `outbox`.
 * Once the database is open, `write` starts its transaction before it
 * returns, so a write begun just before the page unloads still commits.
 * After `close`, or when something else deletes or upgrades the database
 * (sign-out or a new version in another tab, cleared site data), every later
 * call fails: the database is never opened again, so a write can not claim
 * rows that are gone. `onDeleted` runs when something else deletes the
 * database, such as sign-out in another tab.
 */
export function openReplicaDb(
  householdId: string,
  onDeleted: () => void = () => undefined,
): ReplicaPersistence {
  let dbPromise: Promise<IDBDatabase> | null = null;
  let opened: IDBDatabase | null = null;
  let lost: Error | null = null;
  const forget = () => {
    dbPromise = null;
    opened = null;
  };
  const onLost = () => {
    lost ??= new Error("The Replica database was closed from outside");
    forget();
  };
  const db = () => {
    if (lost) return Promise.reject(lost);
    if (dbPromise) return dbPromise;
    const opening = openDb(replicaDbName(householdId), onLost, onDeleted).then(
      (handle) => {
        if (dbPromise === opening) opened = handle;
        return handle;
      },
      (error: unknown) => {
        if (dbPromise === opening) dbPromise = null;
        throw error;
      },
    );
    dbPromise = opening;
    return opening;
  };

  return {
    async load() {
      const handle = await db();
      const transaction = handle.transaction(
        [...SYNC_STORE_NAMES, EXCHANGE_RATE_STORE, META_STORE, OUTBOX_STORE],
        "readonly",
      );
      const tables: WritableTables = emptyReplicaTables();
      const [metaValue, outboxValues, exchangeRates] = await Promise.all([
        promisify<unknown>(transaction.objectStore(META_STORE).get(META_KEY)),
        promisify<unknown[]>(transaction.objectStore(OUTBOX_STORE).getAll()),
        readExchangeRates(transaction),
        ...SYNC_TABLE_NAMES.map((table) =>
          readTable(transaction, table, tables),
        ),
      ]);
      return {
        meta: isStoredMeta(metaValue) ? metaValue : null,
        tables,
        exchangeRates,
        outbox: outboxValues
          .filter(isStoredOutboxEntry)
          .map(upgradeStoredOutboxEntry),
      };
    },

    async loadOutbox() {
      const handle = await db();
      const values = await promisify<unknown[]>(
        handle
          .transaction(OUTBOX_STORE, "readonly")
          .objectStore(OUTBOX_STORE)
          .getAll(),
      );
      return values.filter(isStoredOutboxEntry).map(upgradeStoredOutboxEntry);
    },

    async write(batch) {
      const stores = scopeOf(batch);
      if (stores.length === 0) return;
      if (lost) throw lost;
      const handle = opened ?? (await db());
      const transaction = handle.transaction(stores, "readwrite", {
        durability: stores.includes(OUTBOX_STORE) ? "strict" : "default",
      });
      const done = completion(transaction);
      if (batch.clearTables) {
        for (const table of SYNC_TABLE_NAMES) {
          transaction.objectStore(storeOf(table)).clear();
        }
      }
      for (const table of SYNC_TABLE_NAMES) {
        const writes = batch.tables?.[table];
        if (!writes) continue;
        const store = transaction.objectStore(storeOf(table));
        for (const key of writes.delete) store.delete(key);
        for (const row of writes.put) store.put(row, rowKey(table, row));
      }
      if (batch.exchangeRates) {
        const store = transaction.objectStore(EXCHANGE_RATE_STORE);
        if (batch.exchangeRates.replace) store.clear();
        for (const rate of batch.exchangeRates.put) {
          store.put(rate, exchangeRateKey(rate));
        }
      }
      if (batch.meta) {
        transaction.objectStore(META_STORE).put(batch.meta, META_KEY);
      }
      if (stores.includes(OUTBOX_STORE)) {
        const outbox = transaction.objectStore(OUTBOX_STORE);
        for (const entry of batch.outboxPut ?? []) outbox.put(entry);
        for (const id of batch.outboxDelete ?? []) outbox.delete(id);
      }
      transaction.commit();
      await done;
    },

    close() {
      lost ??= new Error("The Replica database is closed");
      if (opened) opened.close();
      else
        void dbPromise?.then((handle) => {
          handle.close();
        });
      forget();
    },
  };
}
