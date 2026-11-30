"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Icon, { CompanyLogo } from "./Icon";
import { loadNews, newsCache, type NewsArticle } from "../lib/client-data";

export default function CompanyNews({ ticker, onViewAll, embedded = false, expanded = false }: { ticker: string; onViewAll?: () => void; embedded?: boolean; expanded?: boolean }) {
  const [articles, setArticles] = useState<NewsArticle[]>(() => newsCache.peek(ticker) ?? []);
  const [loading, setLoading] = useState(() => !newsCache.peek(ticker));
  const [message, setMessage] = useState("");
  const [loadedTicker, setLoadedTicker] = useState(ticker);
  const controller = useRef<AbortController | null>(null);
  const refreshNews = useCallback(async (force = false) => {
    controller.current?.abort();
    const request = new AbortController(); controller.current = request;
    setLoading(true); setMessage("");
    try {
      const news = await loadNews(ticker, force);
      if (request.signal.aborted) return;
      setArticles(news); setLoadedTicker(ticker);
      if (!news.length) setMessage(`No recent news found for ${ticker}.`);
    } catch (issue) {
      if (!request.signal.aborted) { setMessage(issue instanceof Error ? issue.message : "Company news is unavailable."); setArticles([]); setLoadedTicker(ticker); }
    } finally { if (!request.signal.aborted) setLoading(false); }
  }, [ticker]);
  useEffect(() => {
    const timer = setTimeout(() => { void refreshNews(); }, 0);
    return () => { clearTimeout(timer); controller.current?.abort(); };
  }, [refreshNews]);
  const visible = loadedTicker === ticker ? articles.slice(0, expanded ? 10 : 5) : [];
  const waiting = loading || loadedTicker !== ticker;
  return <section className={`${embedded ? "embedded-news" : "panel news-panel"} ${expanded ? "expanded-news" : ""}`} aria-busy={waiting}><div className="panel-heading"><h2>{expanded || embedded ? `${ticker} · Company News` : "Latest News"}</h2>{onViewAll && <button className="text-button" onClick={onViewAll}>View all<Icon name="chevron" size={12}/></button>}</div>
    <div className="news-list">{visible.map(article => <a className="news-row" key={article.id} href={article.url} target="_blank" rel="noopener noreferrer"><CompanyLogo ticker={ticker}/><div><h3>{article.headline}</h3><p>{article.source}<span>·</span>{new Date(article.datetime * 1000).toLocaleDateString("en-IE", { day: "numeric", month: "short" })}</p>{expanded && <div className="news-summary">{article.summary}</div>}</div><Icon name="arrow" size={13}/></a>)}</div>
    {waiting && !visible.length && <p className="news-message" role="status">Loading {ticker} news…</p>}
    {message && loadedTicker === ticker && <p className="news-message" role="status">{message}</p>}
    <div className="news-footer"><span>Finnhub · {ticker}</span><button className="text-button" onClick={() => { void refreshNews(true); }} disabled={waiting}><Icon name="refresh" size={12} className={waiting ? "spinning" : ""}/>{waiting ? "Loading…" : "Refresh news"}</button></div>
  </section>;
}
