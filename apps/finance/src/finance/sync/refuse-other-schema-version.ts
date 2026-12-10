import { financeJson } from "../http/finance-json.ts";
import {
  readSchemaVersion,
  SCHEMA_VERSION_MISMATCH_STATUS,
} from "./replica-schema-version.ts";

/** A refusal for a request from code with another schema version, or null when the versions match. */
export function refuseOtherSchemaVersion(
  request: Request,
  schemaVersion: number,
) {
  const clientSchemaVersion = readSchemaVersion(request.headers);
  if (clientSchemaVersion === undefined) {
    return financeJson({ error: "invalid-schema-version" }, { status: 400 });
  }
  if (clientSchemaVersion === schemaVersion) return null;
  return financeJson(
    { error: "schema-version", schemaVersion },
    { status: SCHEMA_VERSION_MISMATCH_STATUS },
  );
}
