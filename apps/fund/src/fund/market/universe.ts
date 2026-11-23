import { z } from "zod";
import universeJson from "./universe.json";

const universeSchema = z.array(
  z.object({
    /** The Yahoo symbol, such as `BRK-B`. */
    symbol: z.string(),
    name: z.string(),
    /** A GICS sector name: the index's own, or Yahoo's sector named as in GICS for a stock added from SPY's file. */
    sector: z.string().nullable(),
    /** The GICS sub-industry, or Yahoo's industry for a stock added from SPY's file. */
    industry: z.string().nullable(),
  }),
);

export type UniverseEntry = z.infer<typeof universeSchema>[number];

/**
 * The starting list of the S&P 500, from `universe.json`: the universe of a
 * database that has no accepted update from SPY's holdings file yet. After
 * the first one, the universe in force is the active stocks of
 * `instruments`; read it from there or through `get_universe`.
 */
export const UNIVERSE: readonly UniverseEntry[] =
  universeSchema.parse(universeJson);
