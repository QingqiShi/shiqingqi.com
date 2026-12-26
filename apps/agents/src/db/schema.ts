import { valuesSchema } from "#src/values/values-schema.ts";
import { authSchema } from "./auth-schema.ts";

export const schema = { ...authSchema, ...valuesSchema };
