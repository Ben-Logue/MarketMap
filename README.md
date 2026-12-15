# MarketMap

A responsive market research dashboard built with Next.js, React, and TypeScript. The layout follows the supplied MarketMap reference with a dark sidebar, market index cards, a company chart, metrics, watchlist, sector heatmap, movers, and news. A light theme is also available.

## Important: research and paper trading only

**MarketMap is an experimental software project for market research, education, and simulated trading. It is not a financial adviser, brokerage, or investment management service and is not a substitute for advice from an appropriately authorised professional.**

- **No personalised investment advice:** MarketMap does not assess your financial circumstances, investment objectives, experience, or ability to bear losses, or determine whether a stock or strategy is suitable for you.
- **No real-money trading:** All orders, cash balances, holdings, and trades recorded in the paper portfolio are simulated. MarketMap does not place or execute orders with a broker, accept deposits, or hold or manage your money. Entering details from an actual broker trade only creates a local simulation record.
- **Experimental estimates:** Buy/sell zones, stop references, and setup labels are outputs of fixed technical rules, not instructions to place trades or assurances that an investment is suitable. The model has not been backtested; its outputs do not establish fair value or predict the probability of profit. Simulated returns do not demonstrate achievable real-world performance.
- **Data and investment risks:** Prices may be delayed, incomplete, stale, or unavailable, and some dashboard sections use explicitly labelled illustrative data. Verify information independently before making a real investment decision. Investing can result in loss of capital; targets and stop references do not guarantee returns or execution prices.

These statements describe the project's intended use and limitations. A disclaimer or a paper-trading feature does not, by itself, establish compliance with investment-advice or investment-recommendation rules. Anyone deploying or promoting the application must assess the requirements applicable to their actual service and jurisdiction. See the [Central Bank of Ireland's guidance on investment advice and recommendations](https://www.centralbank.ie/consumer-hub/explainers/what-can-finfluencers-do-to-protect-the-interests-of-consumers).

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
- Zoom the chart with buttons, the slider, or Ctrl/Command + scroll; drag or use arrows to pan. Auto mode reveals actual OHLC candlesticks when zoomed in.
- Record virtual buys and sells in a browser-saved paper portfolio, including manual prices, times, fractional shares, and fees. Paper trade markers appear on the matching stock chart.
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

## Zoom and candlestick charts

Every chart with real history has Auto, Line, and Candles modes. Auto starts as a line and switches to candles when zoomed in. Zoom buttons and the slider anchor to the latest visible time; Ctrl/Command + scroll anchors to the pointer. Drag horizontally or use pan buttons to move through the loaded range. With the chart focused, `+`/`-` zoom, arrow keys pan, and `0` resets. Changing company, timeframe, or current/session mode resets the viewport.

Candlesticks use the actual provider OHLC: completed five-minute bars for 1D and daily bars for longer ranges. Zoom changes the viewport, not the feed resolution; free data delays still apply. No candles are invented for quote samples, held prices, or market closures. Dashed held segments remain visible through closed periods, and a window without completed bars explains that it has no candles. Pointer hover shows open, high, low, and close. Paper entries within the loaded time range appear as B/S markers; select one for its price and source. Markers identify simulated entries and do not alter market history.

## Paper portfolio

Open Paper Trading in the sidebar or use the panel below the company chart. Each browser starts with $10,000 virtual USD, and users can add virtual cash. Buy or sell a dollar amount or fractional shares (up to eight decimal places). Choose the latest available quote, or enter a broker fill price and trade date/time to replicate an actual trade. Manual date/time inputs use the device's timezone; the journal and quote timestamps display Dublin time. Fill prices are always USD, as on a US-stock trade confirmation. Fees can be entered in USD or EUR. An optional purchase FX rate (USD for €1) records the original EUR cost; EUR fees require that rate. Fees are included in cost basis and cash movements.

Use **Edit** in the trade journal, or **Edit last buy** beside a position, to correct an existing fill. Saving replaces the original trade ID and recalculates the ledger, cash and returns; it does not add another purchase. Corrections can change price, share quantity, execution time, fees and purchase FX. Buy/sell direction and ticker stay fixed. A correction that would overspend or invalidate a subsequent sale is rejected without changing saved data.

All cash movements are rounded to cents. Buys add to average cost; partial sells allocate the existing cost basis proportionally, and full closes remove it completely. Trades replay in execution-time order, so backdated entries must obey historical cash and share balances. Overspending, overselling, invalid numbers, duplicate IDs, and future entries are rejected. Add funding if reproducing a trade that exceeds the default virtual balance. This is an entry journal and simulation; it makes no broker requests or real-money transactions, and it does not model slippage, exchange fills, corporate actions, dividends, taxes, or automatic stop/limit orders.

Open positions use available provider quotes, with source dates and times shown. Both the USD percentage return and, when the original purchase FX is recorded, the EUR percentage return are shown. EUR gains use original EUR cost, fees and the current comparison FX rate. A purchase with no historical FX leaves EUR cost and return unknown; it is never inferred from a target percentage. Partial sales allocate both original cost bases proportionally. Virtual cash, portfolio value and realised P/L remain in USD, and the summary labels USD explicitly. Quote refreshes occur while the panel is visible and reuse the browser cache; the selected stock continues its normal refresh. Missing quotes leave total valuation and unrealised profit unknown rather than creating a false loss. Realised profit remains available independently.

The free `/api/exchange-rate` endpoint requests the ECB EUR/USD reference rate through Frankfurter v2, with no key or subscription. It is cached for one hour, validates currency direction, and rejects stale or future rates. Reference-rate dates are displayed; these are not live broker FX quotes, so EUR comparisons use an approximation sign. In **EUR returns & comparison exchange rate**, users can enter the current broker rate for comparison. This override is labelled with its saved timestamp and persists in the ledger until cleared. Stock-feed delays still apply. [Frankfurter reference-rate documentation](https://frankfurter.dev/), [Trading 212 return and FX calculation](https://helpcentre.trading212.com/hc/en-us/articles/11703149198237-How-are-my-return-and-gain-loss-calculated-Invest-Stocks-ISA).

The versioned ledger is saved under `market-map-paper-portfolio-v1` in localStorage, with cross-tab updates. It is local to the browser and origin: localhost and a hosted site have separate portfolios. Clearing browser site data removes it. A storage failure is shown explicitly, corrupt stored data is not overwritten automatically, and Download backup exports the ledger as JSON (there is no import UI yet). Reset requires a second click in the panel and restores the default balance. The portfolio stays separate from the watchlist and API credentials.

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

Predictive investment scoring, automated backtesting, broker execution, authentication, and alerts are not implemented.

Publishing this source code does not grant permission to redistribute third-party market data, news, or other provider content. Before hosting a public instance, check each provider's terms and your plan's display and redistribution permissions; access to a free API does not establish permission for public redistribution. See, for example, [Massive's redistribution policy](https://massive.com/knowledge-base/article/how-can-i-redistribute-massives-market-data).

## Checks

```bash
npm run lint
npm test
npm run build
```
