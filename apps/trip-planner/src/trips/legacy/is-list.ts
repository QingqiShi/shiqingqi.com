export function isList(value: unknown): value is unknown[] {
  return Array.isArray(value);
}
