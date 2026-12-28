export const MAX_TEXTS_PER_REQUEST = 40;

/** One request carries every word that a map shows at once, so that one model call gives a thing the same name in all of its cells. */
export const MAX_MAP_TEXTS_PER_REQUEST = 120;

/** The characters that one request carries at most, unless it carries a single longer text. */
export const MAX_CHARACTERS_PER_REQUEST = 12_000;

/** The same for the texts of a map, which one model call translates together. */
export const MAX_MAP_CHARACTERS_PER_REQUEST = 6_000;
