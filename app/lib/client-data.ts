import { createAsyncCache } from "./async-cache";
import type { Quote } from "./market";
import type { DailyCandle, TradeGuide } from "./trade-guide";
import { appendQuote, type MarketStatus, type PriceObservation } from "./live-market";
import type { EuroRate } from "./exchange-rate";

export type GuideResponse = { ticker: string; source: string; guide: TradeGuide; candles: DailyCandle[] };
export type IntradayResponse = { ticker: string; source: string; sessionDate: string; candles: DailyCandle[]; completedSession: boolean };
export type LiveIntradayResponse = { ticker: string; source: string; candles: (DailyCandle & { provider?: string })[]; connected: boolean; warning?: string };
export type NewsArticle = { id: number; headline: string; summary: string; source: string; url: string; datetime: number };
export class DataRequestError extends Error {
  retryAfter: number;
  constructor(message: string, retryAfter = 0) { super(message); this.retryAfter = retryAfter; }
}
export async function requestJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  const data = await response.json();
  if (!response.ok) throw new DataRequestError(data.error || "Market data is unavailable. Please try again.", response.status === 429 ? Math.max(1, Number(response.headers.get("Retry-After")) || data.retryAfter || 60) : 0);
  return data as T;
}
export const quoteCache = createAsyncCache<Quote>(60000);
export const guideCache = createAsyncCache<GuideResponse>(5 * 60000);
export const newsCache = createAsyncCache<NewsArticle[]>(5 * 60000);
export const intradayCache = createAsyncCache<IntradayResponse>(5 * 60000);
const marketStatusCache = createAsyncCache<MarketStatus>(60000);
const euroRateCache = createAsyncCache<EuroRate>(60 * 60000);
export function loadEuroRate() { return euroRateCache.get("EUR/USD", () => requestJson<EuroRate>("/api/exchange-rate")); }
const liveIntradayCache = createAsyncCache<LiveIntradayResponse>(30000);
export function loadLiveIntraday(ticker: string, force = false) {
  return liveIntradayCache.get(ticker, async () => {
    const data = await requestJson<LiveIntradayResponse>(`/api/live-intraday?ticker=${encodeURIComponent(ticker)}`);
    if (data.ticker !== ticker || !Array.isArray(data.candles)) throw new DataRequestError("Alpaca returned incomplete intraday prices.");
    return data;
  }, force);
}
const observations = new Map<string, PriceObservation[]>();
export function getQuoteObservations(ticker: string): PriceObservation[] { return observations.get(ticker) ?? []; }
export function loadMarketStatus() { return marketStatusCache.get("US", () => requestJson<MarketStatus>("/api/market-status")); }
export function loadIntraday(ticker: string, date: string, force = false) {
  return intradayCache.get(`${ticker}:${date}`, async () => {
    const data = await requestJson<IntradayResponse>(`/api/intraday?ticker=${encodeURIComponent(ticker)}${date ? `&date=${date}` : ""}`);
    if (data.ticker !== ticker || !Array.isArray(data.candles)) throw new DataRequestError("The 1D price response was incomplete.");
    return data;
  }, force);
}
export function loadQuote(ticker: string, force = false) {
  return quoteCache.get(ticker, async () => {
    const data = await requestJson<Quote>(`/api/quote?ticker=${encodeURIComponent(ticker)}`);
    if (!Number.isFinite(data.c) || data.c <= 0) throw new DataRequestError(`No quote is available for ${ticker}.`);
    if (!observations.has(ticker) && observations.size >= 100) observations.delete(observations.keys().next().value!);
    observations.set(ticker, appendQuote(observations.get(ticker) ?? [], data));
    return { ...data, dp: Number.isFinite(data.dp) ? data.dp : 0 };
  }, force);
}
export function loadGuide(ticker: string, force = false) {
  return guideCache.get(ticker, async () => {
    const data = await requestJson<GuideResponse>(`/api/trade-guide?ticker=${encodeURIComponent(ticker)}`);
    if (data.ticker !== ticker || !data.guide || !Array.isArray(data.guide.reasons) || !Array.isArray(data.candles)) throw new DataRequestError("The historical price response was incomplete.");
    return data;
  }, force);
}
export function loadNews(ticker: string, force = false) {
  return newsCache.get(ticker, async () => {
    const data = await requestJson<NewsArticle[]>(`/api/news?ticker=${encodeURIComponent(ticker)}`);
    if (!Array.isArray(data)) throw new DataRequestError("The news response was incomplete.");
    return data.filter(article => article && typeof article.headline === "string" && /^https?:\/\//i.test(article.url));
  }, force);
}
