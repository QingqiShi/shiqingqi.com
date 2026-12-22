/** The page of a stock, or of one part of its page. */
export function stockPagePath(symbol: string, part?: string): string {
  const path = `/stocks/${encodeURIComponent(symbol)}`;
  return part === undefined ? path : `${path}/${part}`;
}
