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

A page is Yahoo's selection, not all the news. In get_data, market_movers gives the stocks that moved most and the news behind each, and news gives every story the source has about a symbol.
