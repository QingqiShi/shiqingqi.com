/**
 * The Select Sector SPDR funds, one for each GICS sector: together they
 * hold every company of the S&P 500, each in the fund of its sector.
 */
export const SECTOR_FUNDS: readonly { fund: string; sector: string }[] = [
  { fund: "xlc", sector: "Communication Services" },
  { fund: "xly", sector: "Consumer Discretionary" },
  { fund: "xlp", sector: "Consumer Staples" },
  { fund: "xle", sector: "Energy" },
  { fund: "xlf", sector: "Financials" },
  { fund: "xlv", sector: "Health Care" },
  { fund: "xli", sector: "Industrials" },
  { fund: "xlk", sector: "Information Technology" },
  { fund: "xlb", sector: "Materials" },
  { fund: "xlre", sector: "Real Estate" },
  { fund: "xlu", sector: "Utilities" },
];
