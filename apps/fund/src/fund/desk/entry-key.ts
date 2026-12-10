/** The record that a trade log entry describes, as its `entryKey` names it. Each is a record that the user made. */
export type EntryRef =
  | { kind: "fill"; fillId: string }
  | { kind: "dividend"; symbol: string; exDate: string }
  | { kind: "split"; symbol: string; date: string }
  | { kind: "spin_off"; parentSymbol: string; date: string; newSymbol: string };

/** The `entryKey` of the trade log entry for each kind of record that the user makes. */
export const entryKey = {
  fill: (fillId: string) => `fill:${fillId}`,
  dividend: (symbol: string, exDate: string) => `dividend:${symbol}:${exDate}`,
  split: (symbol: string, date: string) => `split:${symbol}:${date}`,
  spinOff: (parentSymbol: string, date: string, newSymbol: string) =>
    `spin_off:${parentSymbol}:${date}:${newSymbol}`,
  closeCorrection: (symbol: string, date: string) => `close:${symbol}:${date}`,
};

export function parseEntryKey(key: string): EntryRef | null {
  const [kind, ...parts] = key.split(":");
  if (kind === "fill" && parts.length === 1) {
    return { kind, fillId: parts[0] };
  }
  if (kind === "dividend" && parts.length === 2) {
    return { kind, symbol: parts[0], exDate: parts[1] };
  }
  if (kind === "split" && parts.length === 2) {
    return { kind, symbol: parts[0], date: parts[1] };
  }
  if (kind === "spin_off" && parts.length === 3) {
    return {
      kind,
      parentSymbol: parts[0],
      date: parts[1],
      newSymbol: parts[2],
    };
  }
  return null;
}
