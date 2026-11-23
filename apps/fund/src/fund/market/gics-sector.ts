/** The GICS name of each sector name of the provider that differs from it. */
const GICS_NAMES: Readonly<Record<string, string>> = {
  "Basic Materials": "Materials",
  "Consumer Cyclical": "Consumer Discretionary",
  "Consumer Defensive": "Consumer Staples",
  "Financial Services": "Financials",
  Healthcare: "Health Care",
  Technology: "Information Technology",
};

/** The GICS sector name, as the starting list writes it, for a sector name of the provider. */
export function gicsSector(providerSector: string): string {
  return GICS_NAMES[providerSector] ?? providerSector;
}
