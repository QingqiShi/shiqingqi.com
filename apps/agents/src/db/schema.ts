import { projectsSchema } from "#src/projects/projects-schema.ts";
import { valuesSchema } from "#src/values/values-schema.ts";
import { authSchema } from "./auth-schema.ts";

export const schema = { ...projectsSchema, ...authSchema, ...valuesSchema };
