import type { DailyCandle } from "./trade-guide";

export class MassiveDataError extends Error {
  status: number;
  retryAfter?: number;
  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = "MassiveDataError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

function parseMassiveBars(data: unknown, ticker: string): DailyCandle[] {
  const invalid = () => new MassiveDataError("Massive returned incomplete daily prices. Please try again.", 502);
  if (!data || typeof data !== "object") throw invalid();
  const payload = data as Record<string, unknown>;
  if (!["OK", "DELAYED"].includes(String(payload.status))) throw invalid();
  if (payload.ticker !== ticker || payload.next_url) throw invalid();
  if (payload.resultsCount === 0 && (payload.results === undefined || (Array.isArray(payload.results) && payload.results.length === 0))) return [];
  if (payload.adjusted !== true || !Array.isArray(payload.results) || payload.results.length > 2000 || (payload.resultsCount !== undefined && payload.resultsCount !== payload.results.length)) throw invalid();
  const candles = payload.results.map((row: unknown) => {
    if (!row || typeof row !== "object") throw invalid();
    const bar = row as Record<string, unknown>;
    if (![bar.t, bar.o, bar.h, bar.l, bar.c].every(value => typeof value === "number" && Number.isFinite(value) && value > 0)) throw invalid();
    const { t, o, h, l, c } = bar as { t: number; o: number; h: number; l: number; c: number };
    // Massive uses Unix milliseconds, while the analysis engine uses seconds.
    if (t < 100_000_000_000 || l > Math.min(o, c) || h < Math.max(o, c) || l > h) throw invalid();
    return { time: t / 1000, open: o, high: h, low: l, close: c };
  }).sort((a, b) => a.time - b.time);
  return candles;
}

export function parseMassiveCandles(data: unknown, ticker: string): DailyCandle[] {
  const candles = parseMassiveBars(data, ticker);
  if (new Set(candles.map(candle => Math.floor(candle.time / 86400))).size !== candles.length) throw new MassiveDataError("Massive returned duplicate daily prices. Please try again.", 502);
  return candles;
}

export function marketDate(time: number) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(time));
}

export function validCompletedDate(date: string, now = Date.now()) {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T12:00:00Z`) : NaN;
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === date && date < marketDate(now) && parsed >= now - 730 * 86400000;
}

export function parseMassiveIntraday(data: unknown, ticker: string, date: string): DailyCandle[] {
  const candles = parseMassiveBars(data, ticker);
  if (new Set(candles.map(candle => candle.time)).size !== candles.length || candles.some(candle => marketDate(candle.time * 1000) !== date || candle.time % 300 !== 0)) throw new MassiveDataError("Massive returned inconsistent five-minute prices. Please try again.", 502);
  return candles;
}

type History = { candles: DailyCandle[]; fetchedAt: number; cached: boolean };
type LoaderOptions = { fetcher?: typeof fetch; now?: () => number; ttlMs?: number };

/** Server-side cache: successful histories only, bounded in size, scoped to key and completed date. */
export function createMassiveHistoryLoader({ fetcher = (...args) => fetch(...args), now = Date.now, ttlMs = 6 * 60 * 60 * 1000 }: LoaderOptions = {}) {
  const cache = new Map<string, { candles: DailyCandle[]; fetchedAt: number; expiresAt: number }>();
  const pending = new Map<string, Promise<History>>();
  const cooldowns = new Map<string, number>();

  return async function loadHistory(ticker: string, token: string): Promise<History> {
    if (!/^[A-Z0-9.:-]{1,15}$/.test(ticker)) throw new MassiveDataError("A valid ticker is required.", 400);
    if (!token.trim()) throw new MassiveDataError("Add MASSIVE_API_KEY to .env.local to load daily history, or import a CSV.", 503);
    const clock = now();
    const to = new Date(clock - 86400000).toISOString().slice(0, 10);
    const from = new Date(clock - 365 * 86400000).toISOString().slice(0, 10);
    const cacheKey = `${token}:${ticker}:${to}`;
    const saved = cache.get(cacheKey);
    if (saved && saved.expiresAt > clock) return { candles: saved.candles, fetchedAt: saved.fetchedAt, cached: true };
    if (saved) cache.delete(cacheKey);
    const existing = pending.get(cacheKey);
    if (existing) return existing;
    const cooldown = cooldowns.get(token) ?? 0;
    if (cooldown > clock) throw new MassiveDataError("Massive's request limit was reached. Please wait before analysing another stock.", 429, Math.ceil((cooldown - clock) / 1000));

    const task = (async (): Promise<History> => {
      const query = new URLSearchParams({ adjusted: "true", sort: "asc", limit: "5000" });
      let response: Response;
      try {
        response = await fetcher(`https://api.massive.com/v2/aggs/ticker/${encodeURIComponent(ticker)}/range/1/day/${from}/${to}?${query}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal: AbortSignal.timeout(12000),
        });
      } catch { throw new MassiveDataError("Massive daily prices could not be reached. Try again or import a CSV.", 502); }
      if (response.status === 401) throw new MassiveDataError("Massive could not authenticate your API key. Check MASSIVE_API_KEY in .env.local.", 401);
      if (response.status === 403) throw new MassiveDataError("Your Massive account does not permit this historical-data request. Check your plan's daily aggregate access or import a CSV.", 403);
      if (response.status === 429) {
        const header = response.headers.get("retry-after");
        const parsed = header ? /^\d+$/.test(header) ? Number(header) : Math.ceil((Date.parse(header) - now()) / 1000) : 60;
        const retryAfter = Number.isFinite(parsed) ? Math.max(1, Math.min(3600, parsed)) : 60;
        cooldowns.set(token, now() + retryAfter * 1000);
        throw new MassiveDataError("Massive's request limit was reached. Please wait before analysing another stock.", 429, retryAfter);
      }
      if (!response.ok) throw new MassiveDataError("Massive daily history is unavailable. Try again or import a CSV.", 502);
      let payload: unknown;
      try { payload = await response.json(); } catch { throw new MassiveDataError("Massive returned an unreadable price response. Please try again.", 502); }
      const candles = parseMassiveCandles(payload, ticker);
      const fetchedAt = Math.floor(now() / 1000);
      if (candles.length) {
        if (cache.size >= 100) cache.delete(cache.keys().next().value!);
        cache.set(cacheKey, { candles, fetchedAt, expiresAt: now() + ttlMs });
      }
      return { candles, fetchedAt, cached: false };
    })();
    pending.set(cacheKey, task);
    try { return await task; } finally { pending.delete(cacheKey); }
  };
}

export const loadMassiveHistory = createMassiveHistoryLoader();

type Intraday = { candles: DailyCandle[]; sessionDate: string; fetchedAt: number; cached: boolean };

export function createMassiveIntradayLoader({ fetcher = (...args) => fetch(...args), now = Date.now, ttlMs = 6 * 60 * 60 * 1000 }: LoaderOptions = {}) {
  const cache = new Map<string, { data: Intraday; expiresAt: number }>();
  const pending = new Map<string, Promise<Intraday>>();
  const cooldowns = new Map<string, number>();
  return async function loadIntraday(ticker: string, token: string, date: string): Promise<Intraday> {
    if (!/^[A-Z0-9.:-]{1,15}$/.test(ticker) || !validCompletedDate(date, now())) throw new MassiveDataError("Choose a valid ticker and a completed session within the last two years.", 400);
    if (!token.trim()) throw new MassiveDataError("Add MASSIVE_API_KEY to .env.local to load a 1D chart.", 503);
    const key = `${token}:${ticker}:${date}`;
    const saved = cache.get(key);
    if (saved && saved.expiresAt > now()) return { ...saved.data, cached: true };
    const existing = pending.get(key);
    if (existing) return existing;
    const cooldown = cooldowns.get(token) ?? 0;
    if (cooldown > now()) throw new MassiveDataError("Massive's request limit was reached. The 1D chart will retry shortly.", 429, Math.ceil((cooldown - now()) / 1000));
    const task = (async (): Promise<Intraday> => {
      let response: Response;
      try {
        response = await fetcher(`https://api.massive.com/v2/aggs/ticker/${encodeURIComponent(ticker)}/range/5/minute/${date}/${date}?adjusted=true&sort=asc&limit=5000`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(12000) });
      } catch { throw new MassiveDataError("Five-minute prices could not be reached. Please retry the 1D chart.", 502); }
      if (response.status === 401) throw new MassiveDataError("Massive could not authenticate your API key.", 401);
      if (response.status === 403) throw new MassiveDataError("Your Massive plan does not permit five-minute prices for this session.", 403);
      if (response.status === 429) {
        const seconds = Number(response.headers.get("Retry-After"));
        const retryAfter = Number.isFinite(seconds) && seconds > 0 ? Math.min(3600, Math.ceil(seconds)) : 60;
        cooldowns.set(token, now() + retryAfter * 1000);
        throw new MassiveDataError("Massive's request limit was reached. The 1D chart will retry shortly.", 429, retryAfter);
      }
      if (!response.ok) throw new MassiveDataError("Five-minute prices are unavailable for this session. Please retry.", 502);
      let payload: unknown;
      try { payload = await response.json(); } catch { throw new MassiveDataError("Massive returned an unreadable 1D response.", 502); }
      const candles = parseMassiveIntraday(payload, ticker, date);
      const data = { candles, sessionDate: date, fetchedAt: Math.floor(now() / 1000), cached: false };
      if (candles.length >= 2) {
        if (cache.size >= 100) cache.delete(cache.keys().next().value!);
        cache.set(key, { data, expiresAt: now() + ttlMs });
      }
      return data;
    })();
    pending.set(key, task);
    try { return await task; } finally { pending.delete(key); }
  };
}

export const loadMassiveIntraday = createMassiveIntradayLoader();
