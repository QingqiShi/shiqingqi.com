import {
  LEGACY_SCHEMA_VERSION_HEADER,
  SCHEMA_VERSION_HEADER,
} from "./replica-schema-version.ts";

/** Every response that the handler returns says the server's schema version; an error that it throws goes on to Next. */
export function withSchemaVersion(
  schemaVersion: number,
  handler: (request: Request) => Promise<Response>,
) {
  return async (request: Request) => {
    const response = await handler(request);
    response.headers.set(SCHEMA_VERSION_HEADER, String(schemaVersion));
    response.headers.set(LEGACY_SCHEMA_VERSION_HEADER, String(schemaVersion));
    return response;
  };
}
