import { apiKeysSchema } from "#src/api-keys/api-keys-schema.ts";
import { keyRequestsSchema } from "#src/api-keys/key-requests-schema.ts";
import { registeredAgentsSchema } from "#src/integration/registered-agents-schema.ts";
import { projectsSchema } from "#src/projects/projects-schema.ts";
import { valuesSchema } from "#src/values/values-schema.ts";
import { authSchema } from "./auth-schema.ts";

export const schema = {
  ...projectsSchema,
  ...authSchema,
  ...valuesSchema,
  ...apiKeysSchema,
  ...keyRequestsSchema,
  ...registeredAgentsSchema,
};
