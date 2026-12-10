import {
  readSchemaVersion,
  SCHEMA_VERSION_HEADER,
  SCHEMA_VERSION_MISMATCH_STATUS,
} from "../sync/replica-schema-version.ts";
import type { SyncProblem } from "./types.ts";

export const BACKOFF_MAX_MS = 60_000;

export class SyncHttpError extends Error {
  readonly status: number;
  /** How long the server asked us to wait, from `Retry-After`. */
  readonly retryAfterMs: number;

  constructor(status: number, retryAfterMs = 0) {
    super(`Sync request failed with ${String(status)}`);
    this.name = "SyncHttpError";
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

export class SchemaVersionError extends Error {
  readonly serverSchemaVersion: number;
  readonly serverIsNewer: boolean;

  constructor(serverSchemaVersion: number, schemaVersion: number) {
    super(
      `The server has schema version ${String(serverSchemaVersion)}, not ${String(schemaVersion)}`,
    );
    this.name = "SchemaVersionError";
    this.serverSchemaVersion = serverSchemaVersion;
    this.serverIsNewer = serverSchemaVersion > schemaVersion;
  }
}

function retryAfterMsOf(response: Response): number {
  const seconds = Number(response.headers.get("Retry-After"));
  return Number.isFinite(seconds) && seconds > 0
    ? Math.min(seconds * 1_000, BACKOFF_MAX_MS * 5)
    : 0;
}

export function httpError(response: Response) {
  return new SyncHttpError(response.status, retryAfterMsOf(response));
}

export function isUnauthorised(error: unknown) {
  return error instanceof SyncHttpError && error.status === 401;
}

export function problemOf(error: unknown, online: boolean): SyncProblem {
  if (!online) return "offline";
  if (error instanceof SchemaVersionError) {
    return error.serverIsNewer ? "outdated" : "server-behind";
  }
  if (error instanceof SyncHttpError) {
    if (error.status === 401) return "unauthorised";
    if (error.status === 503) return "not-configured";
    if (error.status === 429) return "busy";
  }
  return "server";
}

export function createSyncSender(request: typeof fetch, schemaVersion: number) {
  return async function send(url: string, init?: RequestInit) {
    const headers = new Headers(init?.headers);
    headers.set(SCHEMA_VERSION_HEADER, String(schemaVersion));
    const response = await request(url, {
      credentials: "same-origin",
      cache: "no-store",
      ...init,
      headers,
    });
    if (response.status === 401) {
      throw new SyncHttpError(401);
    }
    if (response.ok || response.status === SCHEMA_VERSION_MISMATCH_STATUS) {
      const serverSchemaVersion = readSchemaVersion(response.headers);
      if (
        serverSchemaVersion !== undefined &&
        serverSchemaVersion !== schemaVersion
      ) {
        throw new SchemaVersionError(serverSchemaVersion, schemaVersion);
      }
    }
    return response;
  };
}

export type SyncSender = ReturnType<typeof createSyncSender>;
