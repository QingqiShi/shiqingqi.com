/** The BLS series that `get_bls_series` reads, all in one request, with what each one is. */
export const BLS_SERIES = [
  {
    id: "CUUR0000SA0",
    description:
      "CPI-U, all items, not seasonally adjusted (index, 1982-84=100)",
  },
  {
    id: "CUUR0000SA0L1E",
    description:
      "CPI-U, all items less food and energy, not seasonally adjusted (index, 1982-84=100)",
  },
  {
    id: "LNS14000000",
    description: "Unemployment rate, seasonally adjusted (percent)",
  },
  {
    id: "CES0000000001",
    description:
      "Total nonfarm employment, seasonally adjusted (thousands of jobs)",
  },
] as const;

export const BLS_URL = "https://api.bls.gov/publicAPI/v2/timeseries/data/";
