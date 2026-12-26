import { z } from "zod";

/** The SDK takes zod 3 or zod 4 shapes; the agents' tools use zod 4 only. */
export function zodShape(shape: unknown): z.ZodRawShape {
  if (typeof shape !== "object" || shape === null) {
    throw new Error("A tool input is not a shape.");
  }
  const entries = Object.entries(shape).map(
    ([key, value]: [string, unknown]) => {
      if (!(value instanceof z.ZodType)) {
        throw new Error(`${key} is not a zod 4 type.`);
      }
      return [key, value] as const;
    },
  );
  return Object.fromEntries(entries);
}
