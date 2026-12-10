/** The key that two Households' spellings of the same institution name share. Case, width and spacing are ignored. */
export function institutionNameKey(name: string) {
  return name.normalize("NFKC").trim().replaceAll(/\s+/g, " ").toLowerCase();
}
