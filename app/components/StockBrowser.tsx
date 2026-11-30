"use client";

import { useEffect, useState } from "react";
import Icon, { CompanyLogo } from "./Icon";
import { companyStock, type Stock } from "../lib/market";
import { requestJson } from "../lib/client-data";
import type { DirectoryPage } from "../lib/stock-directory";

export default function StockBrowser({ onSelect }: { onSelect: (stock: Stock) => void }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState<DirectoryPage | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true); setError("");
      try {
        const data = await requestJson<DirectoryPage>(`/api/stocks?q=${encodeURIComponent(query)}&offset=${offset}&limit=25`);
        if (!cancelled) setPage(previous => offset && previous ? { ...data, stocks: [...previous.stocks, ...data.stocks] } : data);
      } catch (issue) { if (!cancelled) setError(issue instanceof Error ? issue.message : "The directory is unavailable."); }
      finally { if (!cancelled) setLoading(false); }
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, offset, retry]);

  return <section className="panel full-panel directory-panel" aria-busy={loading}>
    <div className="panel-heading"><div><h2>Explore US stocks</h2><p>Search listed companies and ADRs. Open a stock to load its quote, daily chart, analysis, and news.</p></div><span className="data-badge">Finnhub directory</span></div>
    <div className="directory-controls"><label className="directory-search"><Icon name="search" size={17}/><input value={query} onChange={event => { setQuery(event.target.value); setOffset(0); setPage(null); }} placeholder="Search companies or tickers, e.g. Google, GOOGL, Netflix…" aria-label="Search all US stocks" maxLength={80}/></label><span>{page ? `${page.total.toLocaleString()} matches · ${page.universeTotal.toLocaleString()} companies` : "Loading company directory…"}</span></div>
    {error && <div className="guide-message guide-error" role="alert"><p>{error}</p><button className="text-button" onClick={() => setRetry(value => value + 1)}>Retry</button></div>}
    <div className="stocks-table-wrap"><table className="stocks-table"><thead><tr><th>Company</th><th>Listing</th><th>Type</th><th/></tr></thead><tbody>{page?.stocks.map(stock => <tr key={stock.ticker}><td><button className="stock-identity" onClick={() => onSelect(companyStock(stock.ticker, stock.name))}><CompanyLogo ticker={stock.ticker}/><span><strong>{stock.ticker}</strong><small>{stock.name}</small></span></button></td><td>{stock.exchange}</td><td>{stock.type}</td><td><button className="text-button" onClick={() => onSelect(companyStock(stock.ticker, stock.name))} aria-label={`Open ${stock.ticker}`}>Open stock<Icon name="chevron" size={13}/></button></td></tr>)}</tbody></table></div>
    {loading && <div className="directory-loading" role="status"><Icon name="refresh" className="spinning" size={16}/>Loading companies…</div>}
    {!loading && !error && !page?.stocks.length && <div className="empty-state"><Icon name="search" size={28}/><p>No companies match this search.</p></div>}
    {page?.nextOffset !== null && page?.nextOffset !== undefined && <button className="directory-load-more refresh-button" disabled={loading} onClick={() => setOffset(page.nextOffset!)}>Load more companies<Icon name="chevron" size={14}/></button>}
    <p className="panel-bottom-note">Directory listings do not guarantee that every provider has price history for every symbol. Quotes load when a stock is opened.</p>
  </section>;
}
