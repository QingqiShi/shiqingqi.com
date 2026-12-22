/** The page of one view. */
export function viewPagePath(name: string): string {
  return `/research/views/${encodeURIComponent(name)}`;
}
