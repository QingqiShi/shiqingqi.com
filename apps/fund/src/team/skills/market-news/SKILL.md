---
name: market-news
description: Where to read the market's news of the day, and how. Use it to see what the market is talking about and which companies are in the news, beyond the stocks you already follow.
---

# The market's news

Yahoo Finance's news pages are the market's front page: the stories its editors and the wires put up, newest first, each with the ticker symbols of the companies it is about.

- Stock market news: https://finance.yahoo.com/topic/stock-market-news/
- Earnings: https://finance.yahoo.com/topic/earnings/
- The economy: https://finance.yahoo.com/topic/economic-news/
- Everything, newest first: https://finance.yahoo.com/topic/latest-news/

Read a page with WebFetch. WebFetch hands the page to a smaller model with your prompt, so ask it for every headline word for word, with its source, its time and the ticker symbols shown next to it; a summary loses the stories you did not know to ask about. A page gives a few dozen stories, from the last few hours to the last day or two. Its times are relative to when you read it, such as "3h ago".

A page is Yahoo's selection, not all the news. The yfinance skill shows how to get the day's biggest gainers and losers, and every story Yahoo has about a symbol, in your own code.

## Official releases

These RSS feeds carry releases as they come out, newest first. curl gives a feed whole, with every item's title, link and time.

- The Federal Reserve, all press releases: https://www.federalreserve.gov/feeds/press_all.xml
- The Federal Reserve, monetary policy: https://www.federalreserve.gov/feeds/press_monetary.xml
- The FDA's press releases: https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds/press-releases/rss.xml
- The EIA, Today in Energy: https://www.eia.gov/rss/todayinenergy.xml
- The EIA's press releases: https://www.eia.gov/rss/press_rss.xml
- PR Newswire, companies' own releases: https://www.prnewswire.com/rss/news-releases-list.rss
