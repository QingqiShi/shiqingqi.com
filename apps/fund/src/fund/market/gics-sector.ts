/** Maps each sector name of the provider that differs from its GICS name to that GICS name. */
const GICS_NAMES: Readonly<Record<string, string>> = {
  "Basic Materials": "Materials",
  "Consumer Cyclical": "Consumer Discretionary",
  "Consumer Defensive": "Consumer Staples",
  "Financial Services": "Financials",
  Healthcare: "Health Care",
  Technology: "Information Technology",
};

/** The GICS name of a sector, for the provider's name of that sector. */
export function gicsSector(providerSector: string): string {
  return GICS_NAMES[providerSector] ?? providerSector;
}
