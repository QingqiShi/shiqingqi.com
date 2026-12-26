import { editsSchema } from "#src/edits/edits-schema.ts";
import { authSchema } from "./auth-schema.ts";

export const schema = { ...authSchema, ...editsSchema };
