---
name: yfinance
description: How to get Yahoo Finance's data in your own Python code with the yfinance library: quotes and valuation, financial statements, analysts' estimates, price targets and rating changes, earnings dates, news, holders, options, screeners and price history, for one stock or hundreds.
---

# Yahoo Finance's data in your code

yfinance is a Python library that reads Yahoo Finance. A script that fetches its own data repeats the same analysis on current data each time you run it.

Install it once, into a virtual environment in your home folder:

```
python3 -m venv ~/venv && ~/venv/bin/pip install yfinance
```

Run your scripts with `~/venv/bin/python`. Your home folder is your workspace: the environment stays there from one session to the next, and when it is lost, the same command makes it again. yfinance is not made by Yahoo, so when Yahoo changes its site the library can break until it is updated. `~/venv/bin/pip install -U yfinance` usually fixes it.

## What it gives

For one stock, `t = yf.Ticker("MSFT")`:

- `t.info`: price, market capitalisation, valuation ratios, margins, growth, debt, the 52-week range, the sector and more, under Yahoo's own field names. `t.fast_info` gives the price and a few figures, faster.
- `t.income_stmt`, `t.balance_sheet`, `t.cashflow`: the annual statements, four or five years. `quarterly_income_stmt` and the like give the quarters, and `ttm_income_stmt` and `ttm_cashflow` the trailing twelve months.
- `t.earnings_dates` (past and coming, with the estimate, the reported figure and the surprise), `t.calendar`, `t.earnings_history`.
- `t.earnings_estimate`, `t.revenue_estimate`, `t.eps_trend`, `t.eps_revisions`, `t.growth_estimates`: the analysts' consensus for this quarter, the next, this year and the next, and how it has moved.
- `t.analyst_price_targets`, `t.recommendations`, `t.upgrades_downgrades`: the targets, the spread of ratings, and every rating change with the firm, the grades and the targets.
- `t.news`: Yahoo's recent stories on the stock.
- `t.institutional_holders`, `t.mutualfund_holders`, `t.major_holders`, `t.insider_transactions`.
- `t.options` (the expiry dates) and `t.option_chain(date)`.
- `t.history(period="1y", auto_adjust=False)`, `t.dividends`, `t.splits`.

For many stocks at once:

- `yf.download(symbols, period="1y", auto_adjust=False, threads=False)`: daily prices of a list of symbols, in one table. Hundreds of symbols take seconds.
- `yf.screen("day_gainers")`, `"day_losers"`, `"most_actives"` and the other names in `yf.PREDEFINED_SCREENER_QUERIES`: Yahoo's own screens of the whole US market. `yf.screen(query)` with a `yf.EquityQuery` runs a screen of your own, such as a market capitalisation above a size and a P/E below a level.

## Things to know

- A symbol that `yf.download` could not fetch comes back as a column of empty values, with only a "Failed download" line on stderr, and the script goes on. Check for empty columns before you use the table. With threads on, the first download in a fresh environment can lose a symbol this way ("database is locked"); `threads=False` avoids it.
- Symbols are in Yahoo's form, such as BRK-B.
- Times in `t.info`, such as `regularMarketTime` and `earningsTimestamp`, are Unix seconds.
- The S&P 500's companies and their sectors are in get_data sp500.
- The fund values its holdings and checks its orders against the daily bars from get_data prices. Yahoo's live price is a snapshot and can differ from those bars.
