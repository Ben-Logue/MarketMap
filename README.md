# MarketMap

A responsive market research dashboard built with Next.js, React, and TypeScript. The layout follows the supplied MarketMap reference with a dark sidebar, market index cards, a company chart, metrics, watchlist, sector heatmap, movers, and news. A light theme is also available.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. Copy `.env.example` to `.env.local` and set `FINNHUB_API_KEY` (company search, logos and news), `MASSIVE_API_KEY` (historical daily prices and market status), and your Alpaca credentials (current prices and intraday history). Keep each key on its own line. Restart the development server after editing the environment file. Existing `.env.local` settings are preserved. All credentials stay on the server; `.env.local` is excluded by `.gitignore`.

## Features

- Search Finnhub’s US company directory by name or ticker; use Command/Ctrl+K to focus search. All Stocks includes paginated browsing beyond the ten starter companies.
- Switch companies from search, the watchlist, movers, or the stock browser.
- Add and remove companies, including custom tickers, in a browser-saved watchlist. Existing `market-map-watchlist` and legacy `trading-ben-watchlist` lists are supported.
- Quotes load automatically for the selected stock and watchlist. Recent browser requests are shared and cached for one minute; the selected stock polls every 30 seconds with an explicit refresh. Polling pauses while the tab is hidden and resumes when visible. Manual refresh remains available.
- Daily history and swing analysis load automatically when a company opens. Recent analysis is cached in the browser for five minutes and reused when returning to a stock. The chart starts in 1D Current time mode. The selected stock’s quote refreshes every 30 seconds while the tab is visible. A rolling 24-hour view ends at the current clock time, with held prices drawn using dashed segments. Last trading session mode shows actual five-minute bars.
- Explore company profiles, preview fundamentals, and key metrics.
- Filter the included stocks by sector and daily performance; select heatmap sectors to open the screener.
- Company news loads automatically through Finnhub and is cached for five minutes. Open the original articles or use Refresh news for an explicit refresh.
- Use the dashboard on desktop, tablet, and mobile; theme preference is saved locally.
- Analyse a stock's daily history with the Swing Trade Guide to estimate buy and sell zones, a stop reference, and potential reward/risk for long positions over days or weeks.

## Stock discovery and automatic loading

`/api/stocks?q=netflix&offset=0&limit=25` searches a normalized Finnhub US symbol directory. The directory includes common stocks, ADRs, REITs, MLPs, and NY registered shares with supported ticker formats and USD prices. It excludes warrants and funds. It is cached server-side for 24 hours, and all searches and pagination reuse that snapshot. Queries accept up to 80 characters; page sizes are 1–50. Global search is debounced by 300 ms and ranks exact ticker matches first.

The browser deduplicates concurrent quote, analysis, and news requests, so switching companies or opening another view reuses recent data. Subscriber cancellation prevents late responses from replacing a different company’s state. Provider failures are not cached. Watchlist quotes load automatically. Opening a directory company requests prices only for that company rather than refreshing the whole directory. Data availability for an individual listing still depends on the provider.

## Alpaca prices and current-time charts

Add these lines to `.env.local`, keeping your existing Finnhub and Massive keys:

```dotenv
ALPACA_API_KEY=your_alpaca_key_id
ALPACA_API_SECRET=your_alpaca_secret_key
ALPACA_DATA_PLAN=basic
```

Restart the development server after saving. Use `plus` for an existing Algo Trader Plus subscription or `basic` for the free plan. This setting selects feeds; it does not purchase or upgrade a subscription. The default is the free `basic` plan when omitted. MarketMap is currently configured for free data only. An incomplete credential pair produces a setup error. Without either Alpaca credential the app continues using Finnhub quotes and Massive completed-session charts, with a visible connection notice. Credentials are sent only to the fixed Alpaca market-data host in authentication headers.

`/api/quote?ticker=MU` loads Alpaca daytime and overnight snapshots and selects the newest valid last trade by its provider timestamp. Plus requests SIP (all US exchanges) and BOATS (Blue Ocean overnight). Basic requests live IEX, the 15-minute delayed all-exchange snapshot (`delayed_sip`), and the overnight feed's 15-minute delayed last trade. The newest valid trade wins, so early pre-market prices can update on a delay while IEX is closed. Adding an API key does not require a paid data subscription. When optional Plus access is denied, the same free feeds are used with clear coverage and delay labels. Authentication and provider errors are shown without exposing raw provider responses. A partial outage can preserve the available session with a warning. Daily percentage change uses the previous session's daily close when available, including before a new daily bar exists.

`/api/live-intraday?ticker=MU` backfills the rolling 24-hour chart using five-minute bars from SIP/IEX and BOATS. On Basic, all-exchange SIP history and overnight BOATS history end 16 minutes behind now. Completed delayed SIP bars take precedence over IEX bars for the same interval; newer live IEX bars remain available. Only completed intervals are plotted. Free delayed history omits intervals not complete at the delayed cutoff; the UI labels it delayed. No available bars produces an empty chart or quote-only view, never sample data. Recent intraday requests are deduplicated and cached for 30 seconds on the server and browser, scoped by credentials, plan and ticker on the server. Coverage warnings remain visible even when only one session loads. Every bar retains its feed label.

The selected stock's last trade is polled every 30 seconds while the tab is visible; active intraday history refreshes every minute. This is polling, not a tick-by-tick WebSocket stream. Switching stocks loads data automatically. The quote's actual trade timestamp and the time it was checked are separate. Limited IEX coverage and delayed overnight prices can differ from Trading 212; even complete feeds do not guarantee identical prices or timing.

The chart clock updates every second and its axis reaches now, including weekends and holidays. The consolidated-history request looks back eight calendar days to find the most recent genuine price before the 24-hour window. Only that one earlier bar and the visible window are sent to the browser. This fills the closed period before the first overnight bar (for example, before 01:05 Dublin on Monday) with the previous available price as a dashed held line. An earlier price is never inferred from a later trade; if no preceding observation exists in the lookback, the unknown period stays empty. Long gaps and the extension from the last observation to now are dashed and explicitly labelled as held prices. Their original source timestamps are preserved; a current clock does not imply a new trade. The header chooses the newest quote or completed bar and displays its source. Users can switch between Dublin and New York time. **Last trading session** continues to use Massive's completed-session five-minute history. Massive supplies the market-status indicator; its closed state refers to the exchange sessions and does not indicate whether Blue Ocean is trading overnight.

References: [Alpaca market data plans](https://docs.alpaca.markets/us/docs/about-market-data-api), [overnight feeds and entitlements](https://docs.alpaca.markets/us/docs/245-trading-for-trading-api), [snapshot API](https://docs.alpaca.markets/us/reference/stocksnapshots-1), [historical bars API](https://docs.alpaca.markets/us/reference/stockbars).

## Company logos

Company logos load automatically in the header, watchlists, search results, stock browser, movers, and news. Public Finnhub image URLs are tried first with lazy loading for small icons. A failed public image triggers a server-side company-profile lookup, which also handles companies whose image is stored under a different ticker. The selected company's large image loads eagerly.

Duplicate profile lookups are combined and successful results (including confirmed missing logos) are cached for 24 hours on the server and one hour in the browser. Fallback profile calls are limited to ten per minute per credential to preserve the Finnhub allowance for quotes and news. Transient failures are not cached as missing logos. No API key is included in image URLs or returned to the browser. Only public HTTPS images on Finnhub's static hosts are accepted from profile data. Images send no referrer.

Existing brand marks and ticker initials remain visible until the image loads, and remain the fallback when a company has no available logo or both image sources fail. Ticker changes reset image state so a previous company's image cannot remain on screen.

## Swing Trade Guide

Select a company; its quote, daily history, Swing Trade Guide, and news load automatically. Use the refresh buttons when you explicitly want to update a result. Analysis requires at least 60 completed daily sessions, with the latest session within seven days. Today's candle is excluded. It uses actual historical prices and loads the same daily closes into the chart. Recent analysis is restored from the browser cache when switching back to a company. Massive rate limits display the next retry time and retry automatically.

The application uses three independent providers:

| Provider | Environment variable | Features |
| --- | --- | --- |
| Alpaca | `ALPACA_API_KEY`, `ALPACA_API_SECRET`, `ALPACA_DATA_PLAN` | Current last-trade prices and rolling intraday charts, including overnight feeds |
| Finnhub | `FINNHUB_API_KEY` | Company search, logos, company news, and quotes when Alpaca is not configured |
| Massive | `MASSIVE_API_KEY` | Split-adjusted daily OHLC history, daily charts, completed-session 1D charts, and swing analysis through `/api/trade-guide` |

API credentials are sent in server-side authentication headers. No key is included in browser responses or client bundles. `.env.example` contains placeholders only.

The guide requests one year of Massive daily prices ending yesterday. Successful nonempty histories are cached in server memory for six hours, scoped by ticker, credential, and end date, with a maximum of 100 entries. Simultaneous identical requests share one provider call. A new completed date starts a new cache entry. Analysis is recalculated at request time so freshness checks still apply to cached data. Empty and failed responses are not cached; rate-limit responses set a temporary cooldown and return `Retry-After`. This cache is per server process and resets on restart; a shared cache would be needed for deployment across multiple instances.

After successful analysis, the chart displays the same daily closes and source. 1W through 1Y filter the loaded history; 5Y/MAX show only the history actually loaded and say so. 1D requests five-minute bars for the latest completed New York trading date, and shows the session date, ET time labels, and completed-session status. Available pre-/post-market trades are included and labelled. This completed-session endpoint is separate from the Alpaca current-time chart. The main company price falls back to the last loaded daily close until a current quote is loaded. CSV imports can also populate the daily chart. Calculated reference zones stay visible when a trade fails qualification, with an explicit reference-only notice and rejection reasons. Missing price levels are never invented.

The 1D endpoint is `/api/intraday?ticker=AAPL&date=YYYY-MM-DD`. If the date is omitted, it uses the last available completed New York session from the cached daily history, avoiding weekends and holidays. Requests for today's New York date, future dates, malformed dates, and dates beyond the two-year lookback are rejected. Intraday bars are checked for correct symbol, split adjustment, OHLC values, five-minute alignment, session date, and duplicate timestamps. Successful sessions are cached for six hours on the server and five minutes in the browser; identical concurrent requests share one call. Rate limits are retried automatically. Empty or denied responses produce an explanation and never a sample 1D plot. The 1D selection is preserved when daily history finishes loading.

Alternatively, open **Import a CSV** and choose daily prices for the selected stock. The file is processed locally and never uploaded or persisted. Required columns are `Date,Open,High,Low,Close`, dates use `YYYY-MM-DD`, and extra columns are allowed. An optional `Symbol` or `Ticker` column must match the selected company. Without that column the stock identity cannot be verified. Use consistently split-adjusted OHLC values. File limit: 1 MB and 2,000 rows.

The experimental rules use a 20-/50-day trend filter, 14-day Wilder RSI (35–70), and 14-day Wilder ATR. Daily support/resistance pivots in the last 60 sessions need two bars on each side. Support must be within three ATRs below the close. The buy band is support − 0.1 ATR to support + 0.25 ATR; the sell band is resistance − 0.25 ATR to resistance. A stop reference sits 1.5 ATR below support. A trade qualifies only when rounded prices offer at least 2:1 reward/risk at the highest entry and lowest exit and all other filters pass. Valid calculated zones are returned separately as `referenceLevels`, even for a `no-setup` result; `plan` remains null for rejected trades. Individual missing zones are identified explicitly. Invalid, stale, discontinuous, or insufficient data produces neither zones nor an approved plan. The complete method and indicator references are available inside the panel.

These rules have not been backtested and do not estimate a probability of profit or fair value. They exclude fees, taxes, execution slippage, earnings events, liquidity, and fundamentals. A stop reference does not guarantee an execution price. This is a research feature; it does not submit trades.

## Data status

The index cards, heatmap, movers, and fundamentals are **illustrative preview data**, not current market data. News is loaded from Finnhub, with loading, empty, and error states instead of sample headlines. Automatically loaded prices use Alpaca when configured, otherwise Finnhub. News uses Finnhub. The Swing Trade Guide and loaded daily chart use Massive daily candles or imported daily CSV data, with the source and date displayed. Finnhub quotes may be delayed. Longer chart ranges are illustrative until daily history loads; 1D uses actual prices or an empty state. Live market indices and financial statements are future integrations. Global search and All Stocks use Finnhub’s US directory; the Screener and Top Movers still use the small, explicitly labelled preview dataset.

Predictive investment scoring, paper trading, backtesting, authentication, and alerts are not implemented.

## Checks

```bash
npm run lint
npm test
npm run build
```
