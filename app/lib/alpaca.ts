import type { Quote } from "./market";
import type { DailyCandle } from "./trade-guide";

type Feed = "sip" | "iex" | "delayed_sip" | "boats" | "overnight";
type Credentials = { key: string; secret: string; plan: "plus" | "basic" };
type Snapshot = { latestTrade?: { p?: number; t?: string }; dailyBar?: Bar; prevDailyBar?: Bar };
type Bar = { t: string; o: number; h: number; l: number; c: number };
export class AlpacaError extends Error {
  status: number;
  retryAfter: number;
  constructor(message: string, status = 502, retryAfter = 0) { super(message); this.status = status; this.retryAfter = retryAfter; }
}
export function alpacaCredentials(): Credentials | null {
  const key = process.env.ALPACA_API_KEY?.trim();
  const secret = process.env.ALPACA_API_SECRET?.trim();
  if (!key && !secret) return null;
  if (!key || !secret) throw new AlpacaError("Add both ALPACA_API_KEY and ALPACA_API_SECRET to .env.local.", 503);
  const plan = process.env.ALPACA_DATA_PLAN?.trim() || "basic";
  if (plan !== "plus" && plan !== "basic") throw new AlpacaError("ALPACA_DATA_PLAN must be plus or basic.", 503);
  return { key, secret, plan };
}
const labels: Record<Feed, string> = { sip: "Alpaca · All US exchanges", iex: "Alpaca · IEX only", delayed_sip: "Alpaca · All US exchanges · 15-minute delayed", boats: "Alpaca · Blue Ocean", overnight: "Alpaca · Overnight trades · 15-minute delayed" };
const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const seconds = (t: unknown) => typeof t === "string" ? Date.parse(t) / 1000 : NaN;
const nyDate = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(t * 1000);

export function snapshotQuote(day: Snapshot | undefined, night: Snapshot | undefined, dayFeed: Feed, nightFeed: Feed, now: number): Quote {
  const candidates = [{ snapshot: day, feed: dayFeed }, { snapshot: night, feed: nightFeed }].filter(({ snapshot }) => positive(snapshot?.latestTrade?.p) && positive(seconds(snapshot?.latestTrade?.t)) && seconds(snapshot?.latestTrade?.t) <= now + 5);
  candidates.sort((a, b) => seconds(b.snapshot?.latestTrade?.t) - seconds(a.snapshot?.latestTrade?.t));
  const selected = candidates[0];
  if (!selected) throw new AlpacaError("Alpaca has no last-trade price for this stock.", 404);
  const trade = selected.snapshot!.latestTrade!;
  const t = seconds(trade.t), c = trade.p!;
  const daily = day?.dailyBar;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", hourCycle: "h23" }).format(t * 1000));
  const dailyTime = seconds(daily?.t);
  // Before a new session's daily bar exists, the last daily bar is the previous close.
  const reference = daily && Number.isFinite(dailyTime) && (nyDate(t) > nyDate(dailyTime) || hour >= 20) ? daily.c : day?.prevDailyBar?.c;
  const pc = positive(reference) ? reference : 0;
  return { c, t, pc, d: pc ? c - pc : 0, dp: pc ? (c / pc - 1) * 100 : 0, o: positive(daily?.o) ? daily.o : 0, h: positive(daily?.h) ? daily.h : 0, l: positive(daily?.l) ? daily.l : 0, source: labels[selected.feed], feed: selected.feed, fetchedAt: now };
}

export function parseAlpacaBars(data: unknown, ticker: string, now: number): (DailyCandle & { provider: string })[] {
  if (!data || typeof data !== "object") throw new AlpacaError("Alpaca returned an incomplete chart response.");
  const payload = data as { bars?: Record<string, Bar[]>; next_page_token?: string | null };
  if (!payload.bars || typeof payload.bars !== "object" || payload.next_page_token) throw new AlpacaError("Alpaca returned an incomplete chart response.");
  const bars = payload.bars[ticker] ?? [];
  if (!Array.isArray(bars) || bars.length > 10000) throw new AlpacaError("Alpaca returned invalid chart prices.");
  const result = bars.map(bar => {
    const time = seconds(bar?.t);
    if (!positive(time) || time % 300 !== 0 || ![bar.o, bar.h, bar.l, bar.c].every(positive) || bar.l > Math.min(bar.o, bar.c) || bar.h < Math.max(bar.o, bar.c)) throw new AlpacaError("Alpaca returned invalid five-minute prices.");
    return { time, open: bar.o, high: bar.h, low: bar.l, close: bar.c, provider: "Alpaca" };
  }).filter(bar => bar.time + 300 <= now).sort((a, b) => a.time - b.time);
  if (new Set(result.map(bar => bar.time)).size !== result.length) throw new AlpacaError("Alpaca returned duplicate chart prices.");
  return result;
}

export function createAlpacaClient(credentials: Credentials, { fetcher = fetch, now = () => Date.now() / 1000 }: { fetcher?: typeof fetch; now?: () => number } = {}) {
  async function get(path: string, query: Record<string, string>) {
    let response: Response;
    try { response = await fetcher(`https://data.alpaca.markets/v2/stocks/${path}?${new URLSearchParams(query)}`, { headers: { "APCA-API-KEY-ID": credentials.key, "APCA-API-SECRET-KEY": credentials.secret }, cache: "no-store", signal: AbortSignal.timeout(8000) }); }
    catch { throw new AlpacaError("Alpaca could not be reached. Please retry."); }
    if (!response.ok) {
      const status = [401, 403, 429].includes(response.status) ? response.status : 502;
      throw new AlpacaError(status === 401 ? "Alpaca could not authenticate. Check your Alpaca key and secret." : status === 403 ? "Your Alpaca plan does not include this feed." : status === 429 ? "Alpaca's request limit was reached. Please wait before retrying." : "Alpaca market data is unavailable.", status, status === 429 ? Math.min(300, Math.max(1, Number(response.headers.get("Retry-After")) || 60)) : 0);
    }
    try { return await response.json(); } catch { throw new AlpacaError("Alpaca returned an unreadable response."); }
  }
  type DayResult<T> = { data: T; feed: Feed; warning: string; label: string };
  async function daytime<T>(load: (feed: Feed) => Promise<T>, free: () => Promise<DayResult<T>>): Promise<DayResult<T>> {
    if (credentials.plan === "basic") return free();
    try { return { data: await load("sip"), feed: "sip", warning: "", label: "All US exchanges" }; }
    catch (issue) {
      if (!(issue instanceof AlpacaError) || issue.status !== 403) throw issue;
      return free();
    }
  }
  async function freeFeeds<T>(load: (feed: Feed) => Promise<T>) {
    const [iex, delayed] = await Promise.allSettled([load("iex"), load("delayed_sip")]);
    if (iex.status === "rejected" && delayed.status === "rejected") throw iex.reason;
    return { iex: iex.status === "fulfilled" ? iex.value : undefined, delayed: delayed.status === "fulfilled" ? delayed.value : undefined, partial: iex.status === "rejected" || delayed.status === "rejected" };
  }
  return {
    async quote(ticker: string): Promise<Quote> {
      const snapshot = (feed: Feed) => get("snapshots", { symbols: ticker, feed }).then(data => data[ticker] as Snapshot | undefined);
      const [day, night] = await Promise.allSettled([
        daytime(snapshot, async () => {
          const free = await freeFeeds(snapshot);
          const validTime = (snapshot: Snapshot | undefined) => positive(snapshot?.latestTrade?.p) && positive(seconds(snapshot?.latestTrade?.t)) && seconds(snapshot?.latestTrade?.t) <= now() + 5 ? seconds(snapshot?.latestTrade?.t) : 0;
          const useDelayed = validTime(free.delayed) > validTime(free.iex);
          return { data: useDelayed ? free.delayed : free.iex ?? free.delayed, feed: useDelayed ? "delayed_sip" : "iex", label: "Free daytime feeds", warning: `Free data: live IEX prices plus 15-minute delayed prices from all US exchanges.${free.partial ? " One daytime feed is temporarily unavailable." : ""}` };
        }),
        (async () => {
          if (credentials.plan === "basic") return { data: await snapshot("overnight"), feed: "overnight" as Feed };
          try { return { data: await snapshot("boats"), feed: "boats" as Feed }; }
          catch (issue) { if (!(issue instanceof AlpacaError) || issue.status !== 403) throw issue; return { data: await snapshot("overnight"), feed: "overnight" as Feed }; }
        })(),
      ]);
      if (day.status === "rejected" && night.status === "rejected") throw day.reason;
      const d = day.status === "fulfilled" ? day.value : undefined, n = night.status === "fulfilled" ? night.value : undefined;
      const result = snapshotQuote(d?.data, n?.data, d?.feed ?? "sip", n?.feed ?? "boats", now());
      result.warning = [d?.warning, !d ? "Daytime data unavailable; daily change and metrics may be unavailable." : "", !n ? "Overnight feed unavailable." : n.feed === "overnight" ? "Free overnight last-trade prices are 15-minute delayed." : ""].filter(Boolean).join(" ");
      return result;
    },
    async intraday(ticker: string) {
      const clock = now();
      const bars = async (feed: Feed, delay = 0) => {
        const lag = feed === "delayed_sip" ? 16 * 60 : delay;
        // Reach across weekends and holidays for a real price before the 24h window.
        // Only the consolidated feed needs the extra lookback; the other feeds stay small.
        const lookback = feed === "sip" || feed === "delayed_sip" ? 8 * 86400 : 86400 + 300;
        const data = await get("bars", { symbols: ticker, timeframe: "5Min", start: new Date((clock - lookback) * 1000).toISOString(), end: new Date((clock - lag) * 1000).toISOString(), limit: "10000", adjustment: "raw", sort: "asc", feed: feed === "delayed_sip" ? "sip" : feed });
        return parseAlpacaBars(data, ticker, clock - lag).map(bar => ({ ...bar, provider: labels[feed] }));
      };
      const [day, night] = await Promise.allSettled([
        daytime(feed => bars(feed), async () => {
          const free = await freeFeeds(feed => bars(feed));
          // Prefer the full tape for older intervals; preserve newer live IEX bars.
          const data = [...new Map([...(free.iex ?? []), ...(free.delayed ?? [])].map(bar => [bar.time, bar])).values()].sort((a, b) => a.time - b.time);
          return { data, feed: "delayed_sip", label: "IEX + all US exchanges (15-minute delayed)", warning: `Free data: all-exchange history is 15-minute delayed; newer IEX bars are included when available.${free.partial ? " One daytime feed is temporarily unavailable." : ""}` };
        }),
        (async () => {
          if (credentials.plan === "basic") return { data: await bars("boats", 16 * 60), delayed: true };
          try { return { data: await bars("boats"), delayed: false }; }
          catch (issue) { if (!(issue instanceof AlpacaError) || issue.status !== 403) throw issue; return { data: await bars("boats", 16 * 60), delayed: true }; }
        })(),
      ]);
      if (day.status === "rejected" && night.status === "rejected") throw day.reason;
      const d = day.status === "fulfilled" ? day.value : undefined, n = night.status === "fulfilled" ? night.value : undefined;
      const overnight = (n?.data ?? []).map(bar => ({ ...bar, provider: `${bar.provider}${n?.delayed ? " · 15-minute delayed" : ""}` }));
      const merged = [...new Map([...overnight, ...(d?.data ?? [])].sort((a, b) => a.time - b.time).map(bar => [bar.time, bar])).values()];
      const start = clock - 86400;
      const anchor = merged.filter(bar => bar.time + 300 <= start).at(-1);
      // Keep one genuine earlier observation for forward-filling the closed period.
      // Never extend the first future price backwards into a period with no data.
      const candles = [...(anchor ? [anchor] : []), ...merged.filter(bar => bar.time + 300 > start)];
      return { ticker, candles, source: `Alpaca · ${d?.label ?? "Daytime unavailable"} + ${n ? `Blue Ocean${n.delayed ? " (15-minute delayed)" : ""}` : "Overnight unavailable"}`, warning: [d?.warning, n?.delayed ? "Overnight history is 15-minute delayed." : "", !d || !n ? "Some trading sessions could not be loaded; gaps show held prices." : ""].filter(Boolean).join(" "), fetchedAt: clock };
    },
  };
}
