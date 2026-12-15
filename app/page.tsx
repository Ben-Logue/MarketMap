"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Icon, { CompanyLogo } from "./components/Icon";
import PriceChart, { Sparkline } from "./components/PriceChart";
import CompanyNews from "./components/CompanyNews";
import SwingTradeGuide from "./components/SwingTradeGuide";
import PaperTrading from "./components/PaperTrading";
import { usePaperAccount } from "./lib/use-paper-account";
import type { DailyCandle } from "./lib/trade-guide";
import StockBrowser from "./components/StockBrowser";
import { loadMarketStatus, loadQuote, requestJson } from "./lib/client-data";
import type { DirectoryPage } from "./lib/stock-directory";
import type { MarketStatus, PriceObservation } from "./lib/live-market";
import { companyStock, initialWatchlist, money, percent, readWatchlist, stocks, type Quote, type Stock, type WatchCompany } from "./lib/market";

const navigation = [{ name: "Home", icon: "home" }, { name: "Market Overview", icon: "chart" }, { name: "All Stocks", icon: "search" }, { name: "Watchlist", icon: "star" }, { name: "Paper Trading", icon: "wallet" }, { name: "Screeners", icon: "filter" }, { name: "News", icon: "news" }];
const indices = [{ name: "S&P 500", price: "5,732.18", change: 0.84 }, { name: "NASDAQ", price: "18,236.52", change: 1.02 }, { name: "Dow Jones", price: "41,503.10", change: 0.56 }, { name: "FTSE 100", price: "8,231.44", change: -0.21 }, { name: "DAX", price: "18,720.11", change: 0.38 }];
const sectors = [{ name: "Technology", change: 1.4, className: "technology" }, { name: "Financials", change: 0.8, className: "financials" }, { name: "Healthcare", change: -0.2, className: "healthcare" }, { name: "Consumer Cyclical", change: 0.6, className: "cyclical" }, { name: "Industrials", change: 0.4, className: "industrials" }, { name: "Consumer Defensive", change: -0.1, className: "defensive" }, { name: "Energy", change: 0.3, className: "energy" }, { name: "Utilities", change: -0.4, className: "utilities" }, { name: "Real Estate", change: 0.2, className: "real-estate" }, { name: "Materials", change: 0.7, className: "materials" }];
const tabs = ["Overview", "Chart", "Financials", "News", "Key Metrics", "Profile"];

export default function Home() {
  const paper = usePaperAccount();
  const [view, setView] = useState("Home");
  const [activeTab, setActiveTab] = useState("Overview");
  const [selected, setSelected] = useState<Stock>(() => companyStock(stocks[0].ticker, stocks[0].name));
  const [companies, setCompanies] = useState<WatchCompany[]>(initialWatchlist);
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [range, setRange] = useState("1D");
  const [histories, setHistories] = useState<Record<string, { candles: DailyCandle[]; source: string }>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [directoryResults, setDirectoryResults] = useState<{ query: string; data: DirectoryPage } | null>(null);
  const [searchError, setSearchError] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);
  const [latestPrices, setLatestPrices] = useState<Record<string, PriceObservation>>({});
  const [marketStatus, setMarketStatus] = useState<MarketStatus | null>(null);
  const [marketStatusError, setMarketStatusError] = useState(false);
  const [quoteErrors, setQuoteErrors] = useState<Record<string, string>>({});
  const [sector, setSector] = useState("All sectors");
  const [direction, setDirection] = useState("All stocks");
  const [moverTab, setMoverTab] = useState("Gainers");
  const [light, setLight] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [formError, setFormError] = useState("");
  const [ticker, setTicker] = useState("");
  const [companyName, setCompanyName] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const searchBox = useRef<HTMLDivElement>(null);
  const requestInFlight = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setCompanies(readWatchlist());
      try { setLight(localStorage.getItem("market-map-theme") === "light"); } catch { /* Use the default theme when browser storage is unavailable. */ }
    }, 0);
    const keydown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "k") { event.preventDefault(); searchRef.current?.focus(); setSearchOpen(true); }
      if (event.key === "Escape") { setSearchOpen(false); setShowForm(false); setMobileMenu(false); }
    };
    const outside = (event: MouseEvent) => { if (!searchBox.current?.contains(event.target as Node)) setSearchOpen(false); };
    document.addEventListener("keydown", keydown);
    document.addEventListener("mousedown", outside);
    return () => { clearTimeout(timer); document.removeEventListener("keydown", keydown); document.removeEventListener("mousedown", outside); };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const watchlistSymbols = companies.map(company => company.ticker).join(",");
  useEffect(() => {
    let cancelled = false, pending = false;
    async function update(force = false) {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const data = await loadQuote(selected.ticker, force);
        if (!cancelled) { setQuotes(previous => ({ ...previous, [selected.ticker]: data })); setQuoteErrors(previous => ({ ...previous, [selected.ticker]: "" })); }
      } catch (issue) { if (!cancelled) setQuoteErrors(previous => ({ ...previous, [selected.ticker]: issue instanceof Error ? issue.message : "Quote unavailable" })); }
      finally { pending = false; }
    }
    void update();
    const timer = setInterval(() => { void update(true); }, 30000);
    const visible = () => { if (!document.hidden) void update(true); };
    document.addEventListener("visibilitychange", visible);
    return () => { cancelled = true; clearInterval(timer); document.removeEventListener("visibilitychange", visible); };
  }, [selected]);
  useEffect(() => {
    let cancelled = false, pending = false;
    async function update() {
      if (pending || document.hidden) return;
      pending = true;
      try { const status = await loadMarketStatus(); if (!cancelled) { setMarketStatus(status); setMarketStatusError(false); } }
      catch { if (!cancelled) setMarketStatusError(true); }
      finally { pending = false; }
    }
    void update();
    const timer = setInterval(() => { void update(); }, 60000);
    const visible = () => { if (!document.hidden) void update(); };
    document.addEventListener("visibilitychange", visible);
    return () => { cancelled = true; clearInterval(timer); document.removeEventListener("visibilitychange", visible); };
  }, []);
  useEffect(() => {
    let cancelled = false;
    const symbols = watchlistSymbols.split(",").filter(Boolean);
    void Promise.allSettled(symbols.map(async symbol => ({ symbol, quote: await loadQuote(symbol) }))).then(results => {
      if (cancelled) return;
      const loaded: Record<string, Quote> = {};
      for (const result of results) if (result.status === "fulfilled") loaded[result.value.symbol] = result.value.quote;
      setQuotes(previous => ({ ...previous, ...loaded }));
    });
    return () => { cancelled = true; };
  }, [watchlistSymbols]);
  useEffect(() => {
    if (!searchOpen || !query.trim()) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchLoading(true); setSearchError("");
      try {
        const data = await requestJson<DirectoryPage>(`/api/stocks?q=${encodeURIComponent(query.trim())}&limit=8`);
        if (!cancelled) setDirectoryResults({ query, data });
      } catch (issue) { if (!cancelled) setSearchError(issue instanceof Error ? issue.message : "Company search is unavailable."); }
      finally { if (!cancelled) setSearchLoading(false); }
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, searchOpen]);
  const handleHistoryLoaded = useCallback((candles: DailyCandle[], source: string) => {
    const completed = candles.filter(candle => candle.time < Math.floor(Date.now() / 86400000) * 86400).sort((a, b) => a.time - b.time);
    if (completed.length) {
      setHistories(previous => ({ ...previous, [selected.ticker]: { candles: completed, source } }));
    }
  }, [selected.ticker]);

  const handleLatestObservation = useCallback((observation: PriceObservation) => {
    setLatestPrices(previous => {
      const known = previous[selected.ticker];
      if (known && (known.time > observation.time || (known.time === observation.time && known.price === observation.price && known.source === observation.source && known.provider === observation.provider))) return previous;
      return { ...previous, [selected.ticker]: observation };
    });
  }, [selected.ticker]);

  function saveWatchlist(next: WatchCompany[]) {
    setCompanies(next);
    try { localStorage.setItem("market-map-watchlist", JSON.stringify(next)); }
    catch { setNotice("Browser storage is unavailable. Your watchlist is saved for this session."); }
  }
  function navigate(next: string) { setView(next); setMobileMenu(false); setQuery(""); setSector("All sectors"); }
  function selectStock(stock: Stock) { setSelected(companyStock(stock.ticker, stock.name)); setActiveTab("Overview"); setView("Home"); setQuery(""); setSearchOpen(false); }
  function selectTicker(symbol: string, name?: string) {
    selectStock(companyStock(symbol, name ?? symbol));
  }
  function toggleWatchlist() {
    if (companies.some(company => company.ticker === selected.ticker)) {
      saveWatchlist(companies.filter(company => company.ticker !== selected.ticker));
      setNotice(`${selected.ticker} removed from your watchlist.`);
    } else {
      saveWatchlist([...companies, { ticker: selected.ticker, name: selected.name, price: "Not loaded", change: "Refresh for price", signal: "Pending" }]);
      setNotice(`${selected.ticker} added to your watchlist.`);
    }
  }
  function addCompany(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const symbol = ticker.trim().toUpperCase();
    if (!/^[A-Z0-9.:-]{1,15}$/.test(symbol)) { setFormError("Enter a valid ticker of up to 15 characters."); return; }
    if (companies.some(company => company.ticker === symbol)) { setFormError(`${symbol} is already on your watchlist.`); return; }
    saveWatchlist([...companies, { ticker: symbol, name: companyName.trim() || stocks.find(s => s.ticker === symbol)?.name || symbol, price: "Not loaded", change: "Refresh for price", signal: "Pending" }]);
    setShowForm(false); setTicker(""); setCompanyName(""); setFormError(""); setNotice(`${symbol} added to your watchlist.`);
  }
  async function refreshPrices() {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setRefreshing(true);
    const symbols = [...new Set([selected.ticker, ...companies.map(company => company.ticker)])];
    const loaded: Record<string, Quote> = {};
    let failures = 0;
    await Promise.all(symbols.map(async symbol => {
      try {
        loaded[symbol] = await loadQuote(symbol, true);
      } catch { failures++; }
    }));
    setQuotes(previous => ({ ...previous, ...loaded }));
    setCompanies(previous => {
      const next = previous.map(company => loaded[company.ticker] ? { ...company, price: `$${money(loaded[company.ticker].c)}`, change: percent(loaded[company.ticker].dp) } : company);
      try { localStorage.setItem("market-map-watchlist", JSON.stringify(next)); } catch { /* Session state is retained. */ }
      return next;
    });
    setNotice(failures ? `${Object.keys(loaded).length} quotes refreshed. ${failures} unavailable; check your market data connection and try again.` : "Quotes refreshed from your connected price provider. Daily history and analysis load automatically when you open a stock.");
    setRefreshing(false); requestInFlight.current = false;
  }

  const quote = quotes[selected.ticker];
  const history = histories[selected.ticker];
  const daily = history?.candles[history.candles.length - 1];
  const previousDaily = history?.candles[history.candles.length - 2];
  const newerObservation = latestPrices[selected.ticker] && (!quote || latestPrices[selected.ticker].time > quote.t) ? latestPrices[selected.ticker] : undefined;
  const price = newerObservation?.price ?? quote?.c ?? daily?.close ?? selected.price;
  const change = newerObservation && quote?.pc ? (newerObservation.price / quote.pc - 1) * 100 : quote?.dp ?? (daily && previousDaily ? (daily.close / previousDaily.close - 1) * 100 : selected.change);
  const inWatchlist = companies.some(company => company.ticker === selected.ticker);
  const results = !query.trim() ? stocks : directoryResults?.query === query ? directoryResults.data.stocks.map(stock => companyStock(stock.ticker, stock.name)) : stocks.filter(stock => `${stock.name} ${stock.ticker}`.toLowerCase().includes(query.toLowerCase()));
  const newsCompanyOptions = [...new Map([...stocks, ...companies, selected].map(stock => [stock.ticker, stock])).values()];
  const stockRows = stocks.filter(stock => (sector === "All sectors" || stock.sector === sector) && (direction === "All stocks" || (direction === "Gainers" ? stock.change > 0 : stock.change < 0)));
  const sampleVolumes: Record<string, number> = { AAPL: 54.2, MSFT: 24.1, NVDA: 93.4, TSLA: 112.6, AMZN: 43.8, PLTR: 67.2, AMD: 61.7, META: 19.3, JPM: 8.5, JNJ: 6.1 };
  const movers = [...stocks].sort((a, b) => moverTab === "Losers" ? a.change - b.change : moverTab === "Most Active" ? sampleVolumes[b.ticker] - sampleVolumes[a.ticker] : b.change - a.change).slice(0, 5);
  const metrics = [
    ["Open", quote?.o ? money(quote.o) : daily ? money(daily.open) : selected.price ? money(selected.price * .9867) : "—"],
    ["High", quote?.h ? money(quote.h) : daily ? money(daily.high) : selected.price ? money(selected.price * 1.0014) : "—"],
    ["Low", quote?.l ? money(quote.l) : daily ? money(daily.low) : selected.price ? money(selected.price * .9858) : "—"],
    ["Prev. close", quote?.pc ? money(quote.pc) : previousDaily ? money(previousDaily.close) : selected.price ? money(selected.price / (1 + selected.change / 100)) : "—"],
    ["Market cap", selected.cap], ["P/E ratio", selected.pe],
    ["52-week high", selected.price ? money(selected.price * 1.1379) : "—"],
    ["52-week low", selected.price ? money(selected.price * .7078) : "—"],
    ["Volume", selected.price ? "54.2M" : "—"], ["Avg. volume", selected.price ? "48.1M" : "—"],
  ];
  const watchRows = (full = false) => <div className="watch-rows">{(full ? companies : companies.slice(0, 5)).map(company => {
    const preview = stocks.find(stock => stock.ticker === company.ticker);
    const live = quotes[company.ticker];
    const saved = company.price.startsWith("$");
    const displayPrice = live ? `$${money(live.c)}` : saved ? company.price : preview ? `$${money(preview.price)}` : "—";
    const displayChange = live ? percent(live.dp) : saved ? company.change : preview ? percent(preview.change) : "Awaiting quote";
    return <div className="stock-row" key={company.ticker}><button className="stock-identity" onClick={() => selectTicker(company.ticker, company.name)}><CompanyLogo ticker={company.ticker}/><span><strong>{company.ticker}</strong><small>{company.name}</small></span></button><div className="stock-price"><span>{displayPrice}</span><small className={displayChange.startsWith("-") ? "negative" : displayChange.startsWith("+") ? "positive" : "muted"}>{displayChange}{saved && !live ? " · saved" : ""}</small></div>{full && <button className="icon-button remove-button" aria-label={`Remove ${company.ticker}`} onClick={() => saveWatchlist(companies.filter(item => item.ticker !== company.ticker))}><Icon name="close" size={16}/></button>}</div>;
  })}{companies.length === 0 && <div className="empty-state"><Icon name="star" size={28}/><p>Your next great find starts here.</p><button className="text-button" onClick={() => navigate("All Stocks")}>Explore stocks <Icon name="arrow" size={14}/></button></div>}</div>;
  const heatmap = <section className="panel heatmap-panel"><div className="panel-heading"><h2>Market Heatmap</h2><button className="icon-button" aria-label="Explore market sectors" onClick={() => navigate("Screeners")}><Icon name="chevron" size={17}/></button></div><div className="heatmap">{sectors.map(item => <button key={item.name} onClick={() => { setView("Screeners"); setSector(item.name); }} className={`heat-cell ${item.className} ${item.change < 0 ? "heat-negative" : ""}`}><strong>{item.name}</strong><span>{item.change > 0 ? "+" : ""}{item.change.toFixed(1)}%</span>{item.name === "Technology" && <div className="heat-stocks"><span>AAPL<small>+1.4%</small></span><span>MSFT<small>+0.5%</small></span><span>NVDA<small>+2.1%</small></span></div>}</button>)}</div><div className="heatmap-legend"><span>Sample sector performance</span><span>−<i/>+</span></div></section>;

  return <div className={`app-shell ${light ? "light-theme" : ""}`}>
    {mobileMenu && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setMobileMenu(false)}/>}
    <aside className={`sidebar ${mobileMenu ? "open" : ""}`}>
      <Link className="brand" href="/" aria-label="MarketMap home"><span className="brand-mark"><i/><i/><i/></span><span>Market<span className="brand-map">Map</span></span></Link>
      <div className="workspace-label">YOUR WORKSPACE</div>
      <nav aria-label="Main navigation">{navigation.map(item => <button key={item.name} onClick={() => navigate(item.name)} className={`nav-item ${view === item.name ? "active" : ""}`} aria-current={view === item.name ? "page" : undefined}><Icon name={item.icon}/><span>{item.name}</span>{item.name === "Watchlist" && <small>{companies.length}</small>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="connection"><span/>Your market, in focus.</div><div className="sidebar-source"><Icon name="github" size={27}/><div>Built for the curious<small>Alpaca prices · Finnhub · Massive</small></div></div><div className="sidebar-version">MARKETMAP <span>v1.0</span></div></div>
    </aside>
    <main className="main-content">
      <header className="topbar"><button className="icon-button mobile-menu-button" aria-label="Open navigation" onClick={() => setMobileMenu(true)}><Icon name="menu"/></button><div className="global-search" ref={searchBox}><Icon name="search" size={19}/><input ref={searchRef} value={query} onChange={event => { setQuery(event.target.value); setSearchOpen(true); }} onFocus={() => setSearchOpen(true)} onKeyDown={event => { if (event.key === "Enter" && results[0]) selectStock(results[0]); }} placeholder="Search any company or ticker (e.g. AAPL, TSLA, MSFT)..." role="combobox" aria-autocomplete="list" aria-label="Search companies" aria-expanded={searchOpen} aria-controls="company-search-results" autoComplete="off"/><kbd>⌘ K</kbd>{searchOpen && <div id="company-search-results" className="search-results"><span className="search-label">{query ? "SEARCH RESULTS" : "POPULAR COMPANIES"}</span>{results.slice(0, 8).map(stock => <button key={stock.ticker} onClick={() => selectStock(stock)}><CompanyLogo ticker={stock.ticker}/><span><strong>{stock.ticker}</strong><small>{stock.name}</small></span><Icon name="arrow" size={15}/></button>)}{query.trim() && (searchLoading || directoryResults?.query !== query) && !searchError && <div className="search-feedback" role="status">Searching the US stock directory…</div>}{searchError && query.trim() && <div className="search-feedback" role="alert">{searchError}</div>}{!searchLoading && directoryResults?.query === query && results.length === 0 && <div className="no-results">No matching companies.<button className="text-button" onClick={() => { setTicker(query); setShowForm(true); setSearchOpen(false); }}>Add a custom ticker</button></div>}</div>}</div><div className="topbar-actions"><span className={`market-status market-${marketStatusError ? "unknown" : marketStatus?.state ?? "unknown"}`}><span/>{marketStatusError ? "Market status unavailable" : marketStatus?.state === "open" ? "Market open" : marketStatus?.state === "closed" ? "Market closed" : marketStatus?.state === "pre-market" ? "Pre-market" : marketStatus?.state === "after-hours" ? "After-hours" : "Checking market status…"}</span><span className="region-indicator" title="US markets · prices in USD"><Icon name="globe" size={17}/><span>USD</span></span><button className="icon-button theme-toggle" aria-label={light ? "Switch to dark theme" : "Switch to light theme"} onClick={() => { setLight(!light); try { localStorage.setItem("market-map-theme", !light ? "light" : "dark"); } catch { /* Session theme still works. */ } }}><Icon name={light ? "moon" : "sun"} size={18}/></button></div></header>
      <div className="page-intro"><div><span className="eyebrow">YOUR DAILY MARKET PULSE</span><h1>{view === "Home" ? "A little clarity. A bigger picture." : view}</h1></div><button className="refresh-button" disabled={refreshing} onClick={refreshPrices}><Icon name="refresh" size={14} className={refreshing ? "spinning" : ""}/>{refreshing ? "Refreshing…" : "Refresh quotes"}</button></div>
      <section className="indices" aria-label="Illustrative market indices">{indices.map((index, i) => <article className="index-card" key={index.name}><div><span className="index-name">{index.name}</span><div className="index-values"><strong>{index.price}</strong><small className={index.change < 0 ? "negative" : "positive"}>{percent(index.change)}</small></div></div><Sparkline seed={i + 2} negative={index.change < 0}/></article>)}</section>
      {(view === "Home" || view === "Market Overview") && <>
        <div className="dashboard-main"><section className="panel stock-panel"><div className="stock-header"><div className="selected-company"><CompanyLogo ticker={selected.ticker} large/><div><div className="ticker-heading"><h2>{selected.ticker}</h2><span className="exchange-badge">US</span></div><p>{selected.name}</p></div></div><div className="selected-price"><div><strong>{price ? `$${money(price)}` : quoteErrors[selected.ticker] ? "Unavailable" : "Loading…"}</strong>{price > 0 && <span className={change < 0 ? "negative" : "positive"}>{percent(change)}</span>}</div><small>{newerObservation ? `${newerObservation.provider ?? (newerObservation.source === "bar" ? "Massive" : quote?.source ?? "Price feed")} · ${newerObservation.source === "bar" ? "Bar ended" : "Trade as of"} ${new Date(newerObservation.time * 1000).toLocaleString("en-IE", { timeZone: "Europe/Dublin", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} Dublin · Auto 30s` : quote ? `${quote.source ?? "Finnhub"} · Price as of ${new Date(quote.t * 1000).toLocaleString("en-IE", { timeZone: "Europe/Dublin", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} Dublin · Auto 30s` : daily ? `${history.source} · ${new Date(daily.time * 1000).toLocaleDateString("en-IE", { timeZone: "UTC", day: "numeric", month: "short" })} close` : quoteErrors[selected.ticker] || "Loading quote automatically…"}</small></div><button className={`primary-button watch-toggle ${inWatchlist ? "is-saved" : ""}`} onClick={toggleWatchlist}><Icon name={inWatchlist ? "check" : "plus"} size={17}/>{inWatchlist ? "In Watchlist" : "Add to Watchlist"}</button></div>
          <div className="stock-tabs" role="tablist" aria-label="Stock details">{tabs.map(tab => <button key={tab} role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? "active" : ""} onClick={() => setActiveTab(tab)}>{tab}</button>)}</div>
          <div className="stock-content" role="tabpanel" aria-label={activeTab}>
            {(activeTab === "Overview" || activeTab === "Chart") && <div className={`chart-and-metrics ${activeTab === "Chart" ? "chart-only" : ""}`}><PriceChart key={selected.ticker} ticker={selected.ticker} price={selected.price || price || 100} range={range} onRangeChange={setRange} history={histories[selected.ticker]} quote={quote} quoteError={quoteErrors[selected.ticker]} marketStatus={marketStatusError ? null : marketStatus} onLatestObservation={handleLatestObservation} paperTrades={paper.account?.trades.filter(trade => trade.ticker === selected.ticker)}/>{activeTab === "Overview" && <div className="metrics-table">{metrics.map(([label, value], i) => <div key={label}><span>{label}{(quote || daily) && i >= 4 ? "*" : ""}</span><strong>{value}</strong></div>)}</div>}</div>}
            {(activeTab === "Financials" || activeTab === "Key Metrics") && <div className="expanded-metrics"><div className="detail-heading"><span className="eyebrow">{activeTab === "Financials" ? "COMPANY FUNDAMENTALS" : "AT A GLANCE"}</span><h3>{selected.name}</h3><p>Preview fundamentals. Live financial statements are not connected yet.</p></div><div className="metric-cards">{metrics.slice(activeTab === "Financials" ? 4 : 0).map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div></div>}
            {activeTab === "Profile" && <div className="company-profile"><span className="eyebrow">ABOUT THE COMPANY</span><h3>{selected.name}</h3><p>{selected.description}</p><div><span>Symbol<strong>{selected.ticker}</strong></span><span>Sector<strong>{selected.sector}</strong></span><span>Currency<strong>USD</strong></span></div></div>}
            {activeTab === "News" && <CompanyNews ticker={selected.ticker} embedded/>}
          </div><div className="stock-panel-footer"><span><span className="status-dot"/> {newerObservation?.source === "bar" ? `${newerObservation.provider ?? "Massive"} · *sample fundamentals` : quote ? `${quote.source ?? "Finnhub"} · *sample fundamentals` : daily ? "Daily close loaded · *sample fundamentals" : "Preview data"}</span><span>{histories[selected.ticker] ? "Daily history loaded · Fundamentals illustrative" : "Chart & fundamentals are illustrative"} <Icon name="info" size={12}/></span></div>
        </section>
        <aside className="right-column"><section className="panel explore-panel"><div className="explore-heading"><span className="explore-icon"><Icon name="search" size={23}/></span><div><h2>Search & Explore</h2><p>Your next opportunity starts here.</p></div></div><button className="explore-search" onClick={() => { searchRef.current?.focus(); setSearchOpen(true); }}><Icon name="search" size={17}/><span>Search company or ticker…</span><kbd>/</kbd></button><div className="quick-tickers">{stocks.slice(0, 5).map(stock => <button key={stock.ticker} onClick={() => selectStock(stock)}>{stock.ticker}</button>)}</div></section><section className="panel watchlist-panel"><div className="panel-heading"><h2><Icon name="star"/>Watchlist <span className="count">{companies.length}</span></h2><button className="text-button" onClick={() => navigate("Watchlist")}>View all<Icon name="chevron" size={12}/></button></div>{watchRows()}<button className="watchlist-add" onClick={() => { setFormError(""); setShowForm(true); }}><Icon name="plus" size={14}/>Add a company</button></section></aside></div>
        <PaperTrading key={`paper:${selected.ticker}`} stock={selected} quotes={quotes} account={paper.account} ready={paper.ready} storageMessage={paper.message} update={paper.update} onSelect={selectTicker}/>
        <SwingTradeGuide key={`guide:${selected.ticker}`} ticker={selected.ticker} onHistoryLoaded={handleHistoryLoaded}/>
        <div className="dashboard-bottom">{heatmap}<section className="panel movers-panel"><div className="panel-heading"><h2>Top Movers</h2><span className="tiny-label">PREVIEW</span></div><div className="mover-tabs">{["Gainers", "Losers", "Most Active"].map(tab => <button key={tab} className={tab === moverTab ? "active" : ""} onClick={() => setMoverTab(tab)}>{tab}</button>)}</div>{movers.map(stock => <div className="stock-row mover-row" key={stock.ticker}><button className="stock-identity" onClick={() => selectStock(stock)}><CompanyLogo ticker={stock.ticker}/><span><strong>{stock.ticker}</strong><small>{stock.name}</small></span></button><span className="mover-price">${money(stock.price)}</span><span className={stock.change < 0 ? "negative" : "positive"}>{percent(stock.change)}</span></div>)}<div className="panel-bottom-note">Illustrative performance & trading volume.</div></section><CompanyNews ticker={selected.ticker} onViewAll={() => navigate("News")}/></div>
      </>}
      {view === "Watchlist" && <section className="panel full-panel"><div className="panel-heading"><div><h2>Your Watchlist <span className="count">{companies.length}</span></h2><p>Keep the companies you care about close. Quotes load automatically; previously saved prices are shown while updating.</p></div><button className="primary-button" onClick={() => { setFormError(""); setShowForm(true); }}><Icon name="plus" size={16}/>Add company</button></div>{watchRows(true)}</section>}
      {view === "Paper Trading" && <PaperTrading key={`paper:${selected.ticker}`} stock={selected} quotes={quotes} account={paper.account} ready={paper.ready} storageMessage={paper.message} update={paper.update} onSelect={selectTicker}/>}
      {view === "All Stocks" && <StockBrowser onSelect={selectStock}/>}
      {view === "Screeners" && <section className="panel full-panel"><div className="panel-heading"><div><h2>{view === "Screeners" ? "Find your next opportunity" : "Explore the market"}</h2><p>Browse the preview universe. This screener uses the small preview set. Use All Stocks to search the full US directory.</p></div><span className="data-badge">Sample data</span></div><div className="stock-filters"><label>Sector<select value={sector} onChange={event => setSector(event.target.value)}>{["All sectors", ...new Set([...stocks.map(stock => stock.sector), ...sectors.map(item => item.name)])].map(item => <option key={item}>{item}</option>)}</select></label><label>Daily performance<select value={direction} onChange={event => setDirection(event.target.value)}>{["All stocks", "Gainers", "Losers"].map(item => <option key={item}>{item}</option>)}</select></label><span>{stockRows.length} companies</span></div><div className="stocks-table-wrap"><table className="stocks-table"><thead><tr><th>Company</th><th>Sector</th><th>Price</th><th>Day change</th><th>Market cap</th><th/></tr></thead><tbody>{stockRows.map(stock => <tr key={stock.ticker}><td><button className="stock-identity" onClick={() => selectStock(stock)}><CompanyLogo ticker={stock.ticker}/><span><strong>{stock.ticker}</strong><small>{stock.name}</small></span></button></td><td>{stock.sector}</td><td>${money(stock.price)}</td><td className={stock.change < 0 ? "negative" : "positive"}>{percent(stock.change)}</td><td>{stock.cap}</td><td><button className="icon-button" aria-label={`View ${stock.ticker}`} onClick={() => selectStock(stock)}><Icon name="chevron" size={17}/></button></td></tr>)}</tbody></table></div>{stockRows.length === 0 && <div className="empty-state"><Icon name="filter" size={28}/><p>No preview companies match these filters.</p><button className="text-button" onClick={() => { setSector("All sectors"); setDirection("All stocks"); }}>Reset filters</button></div>}</section>}
      {view === "News" && <div className="news-page"><div className="news-company-picker"><label htmlFor="news-company">Following</label><select id="news-company" value={selected.ticker} onChange={event => { const symbol = event.target.value; setSelected(companyStock(symbol, newsCompanyOptions.find(stock => stock.ticker === symbol)?.name ?? symbol)); }}>{newsCompanyOptions.map(stock => <option value={stock.ticker} key={stock.ticker}>{stock.ticker} — {stock.name}</option>)}</select></div><CompanyNews key={selected.ticker} ticker={selected.ticker} expanded/></div>}
      <footer className="page-footer"><span><span className="footer-brand-mark"/> A clearer view of the market.</span><span>Alpaca prices · Finnhub news · Massive history · Other panels use preview data.</span></footer>
    </main>
    {notice && <div className="toast" role="status"><Icon name="info" size={18}/><span>{notice}</span><button className="icon-button" aria-label="Dismiss notification" onClick={() => setNotice("")}><Icon name="close" size={15}/></button></div>}
    {showForm && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setShowForm(false); }}><section className="modal panel" role="dialog" aria-modal="true" aria-labelledby="add-company-title" onKeyDown={event => { if (event.key !== "Tab") return; const focusable = event.currentTarget.querySelectorAll<HTMLElement>('button, input'); const first = focusable[0], last = focusable[focusable.length - 1]; if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); } }}><div className="panel-heading"><h2 id="add-company-title">Add to your watchlist</h2><button className="icon-button" aria-label="Close dialog" onClick={() => setShowForm(false)}><Icon name="close"/></button></div><p>A company worth keeping an eye on.</p><form onSubmit={addCompany}><label>Ticker symbol<input autoFocus value={ticker} onChange={event => setTicker(event.target.value.toUpperCase())} placeholder="e.g. AAPL" maxLength={15} required/></label><label>Company name <span className="muted">(optional)</span><input value={companyName} onChange={event => setCompanyName(event.target.value)} placeholder="e.g. Apple Inc." maxLength={100}/></label>{formError && <p className="negative" role="alert">{formError}</p>}<button className="primary-button" type="submit"><Icon name="plus" size={16}/>Add company</button></form></section></div>}
  </div>;
}
