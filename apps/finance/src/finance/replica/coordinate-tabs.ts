import type { SyncStatus } from "./types.ts";

type TabMessage =
  | { type: "replica-changed" }
  | { type: "outbox-changed" }
  | { type: "status"; status: SyncStatus }
  | { type: "sync-requested" }
  | { type: "status-requested" };

type WireMessage = TabMessage | { type: "hello" };

interface Envelope {
  schemaVersion: number;
  message: WireMessage;
}

/** What a tab from before the rename sends: the same, with the old field name. */
interface LegacyEnvelope {
  rowShape: number;
  message: WireMessage;
}

interface TabCoordinatorOptions {
  /** The BroadcastChannel name, one per Household. */
  name: string;
  /** The schema version of the code in this tab. */
  schemaVersion: number;
  /** This tab now runs the network loop. */
  onLeader: () => void;
  /** A tab with newer code is open. This tab stops leading and never leads again. */
  onNewerTab: (schemaVersion: number) => void;
  onMessage: (message: TabMessage) => void;
}

/**
 * Elects one tab to run the sync loop with the Web Locks API, and lets the
 * tabs talk through a BroadcastChannel. Without Web Locks every tab leads.
 * That only adds traffic, because the server applies each mutation once.
 *
 * Every message carries the schema version of its tab, and each tab says
 * hello when it opens, so tabs that run different code find each other.
 * When a tab finds a newer one, it gives up the lead for good and the newer
 * tab leads. A tab hears only tabs of its own schema version, with one
 * exception: a newer tab also hears when an older tab adds to the Outbox.
 */
export function coordinateTabs(options: TabCoordinatorOptions) {
  const channel =
    typeof BroadcastChannel === "undefined"
      ? null
      : new BroadcastChannel(options.name);
  const abort = new AbortController();
  let release: (() => void) | null = null;
  let closed = false;
  let newestSchemaVersion = options.schemaVersion;

  function post(message: WireMessage) {
    const envelope: Envelope = {
      schemaVersion: options.schemaVersion,
      message,
    };
    channel?.postMessage(envelope);
  }

  function receive(envelope: Envelope | LegacyEnvelope) {
    const { message } = envelope;
    const schemaVersion =
      "schemaVersion" in envelope ? envelope.schemaVersion : envelope.rowShape;
    if (schemaVersion > newestSchemaVersion) {
      newestSchemaVersion = schemaVersion;
      abort.abort();
      release?.();
      release = null;
      options.onNewerTab(schemaVersion);
      return;
    }
    if (newestSchemaVersion > options.schemaVersion) return;
    if (schemaVersion < options.schemaVersion) {
      if (message.type === "hello") post({ type: "hello" });
      else if (message.type === "outbox-changed") options.onMessage(message);
      return;
    }
    if (message.type !== "hello") options.onMessage(message);
  }

  if (channel) {
    channel.onmessage = (event: MessageEvent<Envelope | LegacyEnvelope>) => {
      receive(event.data);
    };
  }
  post({ type: "hello" });

  const canLead = () =>
    !closed && newestSchemaVersion === options.schemaVersion;
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (typeof locks?.request === "function") {
    locks
      .request(options.name, { signal: abort.signal }, () => {
        if (!canLead()) return Promise.resolve();
        options.onLeader();
        return new Promise<void>((resolve) => {
          release = resolve;
        });
      })
      .catch(() => {
        // An abort rejects the request. Nothing waits for it.
      });
  } else {
    queueMicrotask(() => {
      if (canLead()) options.onLeader();
    });
  }

  return {
    broadcast(message: TabMessage) {
      post(message);
    },
    close() {
      closed = true;
      abort.abort();
      release?.();
      channel?.close();
    },
  };
}
