---
name: economic-data
description: Where to get economic data in your own code: inflation, jobs, interest rates, the Treasury yield curve, credit spreads, oil and thousands of other series, from FRED, the US Treasury and the New York Fed.
---

# Economic data

## FRED

FRED, the St. Louis Fed's database, has most US economic series as CSV, with no key. They include the series of the Bureau of Labor Statistics and the Treasury:

```
https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCSL
https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10,DGS2&cosd=2026-01-01,2026-01-01
```

Several series come in one table, one column each. `cosd` gives the first date, one per series; without it you get the whole history. A day with no value, such as a holiday, is empty.

Some series:

- Inflation: CPIAUCSL (CPI), CPILFESL (core CPI), PCEPI and PCEPILFE (PCE and core PCE), T10YIE (10-year breakeven inflation)
- Jobs: UNRATE (the unemployment rate), PAYEMS (nonfarm payrolls, thousands), ICSA (initial jobless claims)
- Rates: DFF and EFFR (the federal funds rate), SOFR, DGS3MO, DGS2, DGS10, DGS30 (Treasury yields), T10Y2Y (10-year less 2-year)
- Credit and markets: BAMLH0A0HYM2 (the high-yield spread), BAMLC0A0CM (the investment-grade spread), VIXCLS, DCOILWTICO (WTI oil)

Find others at https://fred.stlouisfed.org by searching for a name. FRED refuses a request that claims to be a web browser: fetch with curl's or Python's own user agent. FRED returns each series as revised, and its latest observation can be a day or more behind the source.

## The sources

- The Treasury's daily par yield curve, every maturity from 1 month to 30 years, on the day it is published: https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/2026/all?type=daily_treasury_yield_curve&field_tdr_date_value=2026&page&_format=csv (put the year in both places).
- The New York Fed's rates, as JSON: https://markets.newyorkfed.org/api/rates/unsecured/effr/last/30.json for the effective federal funds rate, and `secured/sofr` in place of `unsecured/effr` for SOFR.
- The Bureau of Labor Statistics' own API (https://api.bls.gov/publicAPI/v2/timeseries/data/) allows only a few requests a day without a key, and the whole team shares them; FRED carries the same series.
