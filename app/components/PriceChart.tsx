"use client";

import { useEffect, useId, useState } from "react";
import { money, type Quote } from "../lib/market";
import { currentTimeline, type MarketStatus, type PriceObservation } from "../lib/live-market";
import InteractivePricePlot from "./InteractivePricePlot";
import type { PaperTrade } from "../lib/paper-trading";
import type { DailyCandle } from "../lib/trade-guide";
import { DataRequestError, getQuoteObservations, loadIntraday, loadLiveIntraday, type LiveIntradayResponse, type IntradayResponse } from "../lib/client-data";

export const ranges = ["1D", "1W", "1M", "3M", "6M", "1Y", "5Y", "MAX"];

function series(seed: number, length: number) {
  let n = seed + 17;
  let value = 24;
  return Array.from({ length }, (_, i) => {
    n = (n * 16807) % 2147483647;
    value += (n / 2147483647 - 0.46) * 8;
    return value + i * 0.2;
  });
}

export function Sparkline({ negative = false, seed = 1 }: { negative?: boolean; seed?: number }) {
  const data = series(seed * 97, 25);
  const min = Math.min(...data), max = Math.max(...data);
  const points = data.map((v, i) => `${i * 3},${negative ? 6 + (v - min) / (max - min) * 30 : 38 - (v - min) / (max - min) * 30}`).join(" ");
  return <svg className={`sparkline ${negative ? "negative" : ""}`} viewBox="0 0 76 44" aria-hidden="true"><polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"/></svg>;
}

type History = { candles: DailyCandle[]; source: string };
const dateLabel = (time: number) => new Date(time * 1000).toLocaleDateString("en-IE", { day: "numeric", month: "short", timeZone: "UTC" });

export default function PriceChart({ ticker, price, range, onRangeChange, history, quote, quoteError, marketStatus, onLatestObservation, paperTrades = [] }: { ticker: string; price: number; range: string; onRangeChange: (range: string) => void; history?: History; quote?: Quote; quoteError?: string; marketStatus?: MarketStatus | null; onLatestObservation?: (observation: PriceObservation) => void; paperTrades?: PaperTrade[] }) {
  const id = useId().replace(/:/g, "");
  const [hover, setHover] = useState<number | null>(null);
  const [mode, setMode] = useState<"current" | "session">("current");
  const [zone, setZone] = useState("Europe/Dublin");
  const [clock, setClock] = useState<number | null>(null);
  useEffect(() => {
    if (range !== "1D" || mode !== "current") return;
    const update = () => setClock(Date.now() / 1000);
    const initial = setTimeout(update, 0);
    const interval = setInterval(update, 1000);
    return () => { clearTimeout(initial); clearInterval(interval); };
  }, [range, mode]);
  const now = clock ?? 0;
  const isCurrent = range === "1D" && mode === "current";
  const zoneName = zone === "Europe/Dublin" ? "Dublin" : "New York";
  const fullTime = (time: number) => new Date(time * 1000).toLocaleString("en-IE", { timeZone: zone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const dayCounts: Record<string, number> = { "1W": 7, "1M": 31, "3M": 93, "6M": 186, "1Y": 366 };
  const latest = history?.candles[history.candles.length - 1];
  const dailyCandles = history?.candles.filter(candle => !latest || !dayCounts[range] || candle.time >= latest.time - dayCounts[range] * 86400) ?? [];
  const todayNY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const completed = history?.candles.filter(candle => new Date(candle.time * 1000).toISOString().slice(0, 10) < todayNY);
  const sessionDate = completed?.length ? new Date(completed[completed.length - 1].time * 1000).toISOString().slice(0, 10) : "";
  const requestKey = `${ticker}:${sessionDate}`;
  const [intraday, setIntraday] = useState<{ key: string; data: IntradayResponse } | null>(null);
  const [intradayError, setIntradayError] = useState<{ key: string; message: string; retryAt: number } | null>(null);
  const [retry, setRetry] = useState(0);
  const [live, setLive] = useState<LiveIntradayResponse | null>(null);
  const [liveError, setLiveError] = useState("");
  useEffect(() => {
    if (!isCurrent) return;
    let cancelled = false, pending = false;
    async function update(force = false) {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const data = await loadLiveIntraday(ticker, force);
        if (!cancelled) { setLive(data); setLiveError(""); }
      } catch (issue) { if (!cancelled) setLiveError(issue instanceof Error ? issue.message : "Alpaca chart refresh failed."); }
      finally { pending = false; }
    }
    void update();
    const interval = setInterval(() => { void update(true); }, 60000);
    const visible = () => { if (!document.hidden) void update(true); };
    document.addEventListener("visibilitychange", visible);
    return () => { cancelled = true; clearInterval(interval); document.removeEventListener("visibilitychange", visible); };
  }, [isCurrent, ticker]);
  useEffect(() => {
    if (range !== "1D" || (isCurrent && (!live || live.connected))) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setIntradayError(null);
      try {
        const data = await loadIntraday(ticker, sessionDate);
        if (!cancelled) setIntraday({ key: requestKey, data });
      } catch (issue) {
        if (!cancelled) setIntradayError({ key: requestKey, message: issue instanceof Error ? issue.message : "The 1D chart could not be loaded.", retryAt: issue instanceof DataRequestError && issue.retryAfter ? Date.now() + issue.retryAfter * 1000 : 0 });
      }
    }, 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [range, ticker, sessionDate, requestKey, retry, isCurrent, live]);
  useEffect(() => {
    if (range !== "1D" || intradayError?.key !== requestKey || !intradayError.retryAt) return;
    const timer = setTimeout(() => setRetry(value => value + 1), Math.max(0, intradayError.retryAt - Date.now()));
    return () => clearTimeout(timer);
  }, [range, intradayError, requestKey]);
  const session = intraday?.key === requestKey ? intraday.data : undefined;
  const error = intradayError?.key === requestKey ? intradayError : undefined;
  const isIntraday = range === "1D" && !!session && session.candles.length >= 2;
  const candles = range === "1D" ? session?.candles ?? [] : dailyCandles;
  const quoteSamples: PriceObservation[] = [...getQuoteObservations(ticker), ...(quote ? [{ time: quote.t, price: quote.c, source: "quote" as const, provider: quote.source }] : [])];
  const currentCandles = live?.connected ? live.candles : (session?.candles ?? []).map(candle => ({ ...candle, provider: "Massive" }));
  const timeline = currentTimeline(currentCandles, quoteSamples, now);
  const lastTime = timeline.last?.time;
  const lastPrice = timeline.last?.price;
  const lastSource = timeline.last?.source;
  const lastProvider = timeline.last?.provider;
  useEffect(() => {
    if (lastTime !== undefined && lastPrice !== undefined && lastSource) onLatestObservation?.({ time: lastTime, price: lastPrice, source: lastSource, provider: lastProvider });
  }, [lastTime, lastPrice, lastSource, lastProvider, onLatestObservation]);
  const plotPoints = isCurrent ? timeline.points : candles.map(candle => ({ time: candle.time, price: candle.close, held: false, originalTime: candle.time }));
  const isHistory = isCurrent ? timeline.points.length > 0 : range === "1D" ? isIntraday : candles.length > 0;
  const intradayUnavailable = range === "1D" && !isHistory;
  const clockLabel = (time: number) => new Date(time * 1000).toLocaleTimeString("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const statusLabel = marketStatus?.state === "closed" ? "Exchange sessions closed" : marketStatus?.state === "open" ? "Market open" : marketStatus?.state === "pre-market" ? "Pre-market" : marketStatus?.state === "after-hours" ? "After-hours" : "Market status unavailable";

  const demo = series(ticker.split("").reduce((a, c) => a + c.charCodeAt(0), 0) + ranges.indexOf(range) * 381, 125);
  const demoMin = Math.min(...demo) - 8, demoMax = Math.max(...demo) + 8;
  const data = isHistory ? plotPoints.map(point => point.price) : demo.map(value => price * .985 + (value - demoMin) / (demoMax - demoMin) * price * .016);
  const min = isHistory ? Math.min(...data) - Math.max((Math.max(...data) - Math.min(...data)) * .15, price * .001) : price * .985;
  const max = isHistory ? Math.max(...data) + Math.max((Math.max(...data) - Math.min(...data)) * .15, price * .001) : price * 1.001;
  const xStart = isCurrent ? timeline.start : plotPoints[0]?.time ?? 0;
  const xEnd = isCurrent ? timeline.end : plotPoints[plotPoints.length - 1]?.time ?? 1;
  const xFor = (time: number) => 48 + (time - xStart) / Math.max(1, xEnd - xStart) * 702;
  const yFor = (value: number) => 24 + (1 - (value - min) / (max - min)) * 238;
  const coords = data.map((value, i) => [range === "1D" && isHistory ? xFor(plotPoints[i].time) : 48 + i / Math.max(1, data.length - 1) * 702, yFor(value)]);
  const line = coords.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
  const demoLabels = range === "1D" ? ["09:30", "10:30", "11:30", "12:30", "13:30", "14:30", "15:30", "16:00"] : range === "1W" ? ["Mon", "Tue", "Wed", "Thu", "Fri"] : ["Jan", "Mar", "May", "Jul", "Sep", "Nov"];
  const labels = isCurrent && isHistory ? Array.from({ length: 6 }, (_, i) => {
    const time = timeline.start + i / 5 * (timeline.end - timeline.start);
    return { text: i === 5 ? `Now ${clockLabel(time)}` : fullTime(time), x: xFor(time) };
  }) : isHistory ? Array.from({ length: Math.min(6, plotPoints.length) }, (_, i) => {
    const index = Math.round(i / Math.max(1, Math.min(6, plotPoints.length) - 1) * (plotPoints.length - 1));
    return { text: isIntraday ? clockLabel(plotPoints[index].time) : dateLabel(plotPoints[index].time), x: coords[index][0] };
  }) : demoLabels.map((text, i) => ({ text, x: 48 + i / (demoLabels.length - 1) * 702 }));
  const hovered = hover !== null && hover < data.length ? hover : null;
  const label = isCurrent ? `Current-time view · ${statusLabel} · Last known prices are carried forward with a dashed line, not new trades · ${zoneName} time` : isIntraday ? `Massive five-minute prices · ${session?.sessionDate} · Completed session, not live · ${zoneName} time` : isHistory ? `${history?.source ?? "Daily history"} · Daily closes` : "Illustrative chart";
  return <div className="price-chart">
    <div className="chart-toolbar"><div className="range-buttons">{ranges.map(item => <button key={item} className={range === item ? "active" : ""} onClick={() => { onRangeChange(item); setHover(null); }} aria-pressed={range === item}>{item}</button>)}</div><span className="chart-preview"><span/>{range === "1D" ? isCurrent ? "Current time · Auto 30s" : `5-minute prices · ${zoneName}` : isHistory ? "Daily history" : "Illustrative chart"}</span></div>
    {range === "1D" && <div className="live-chart-controls"><div className="live-view-buttons"><button className={mode === "current" ? "active" : ""} aria-pressed={mode === "current"} onClick={() => { setMode("current"); setHover(null); }}>Current time · 24h</button><button className={mode === "session" ? "active" : ""} aria-pressed={mode === "session"} onClick={() => { setMode("session"); setHover(null); }}>Last trading session</button></div><label>Time zone<select value={zone} onChange={event => setZone(event.target.value)} aria-label="Chart time zone"><option value="Europe/Dublin">Dublin</option><option value="America/New_York">New York</option></select></label></div>}
    {isCurrent && <div className="live-price-status" role="status"><span className={`live-market-label market-${marketStatus?.state ?? "unknown"}`}><i/>{statusLabel}</span><span>{timeline.last ? `Last available ${timeline.last.provider ?? "price"} · ${timeline.last.source === "bar" ? "bar ended" : "quote"} ${fullTime(timeline.last.time)} ${zoneName} · $${money(timeline.last.price)}` : "Waiting for a price…"}</span><strong>{clock === null ? "Synchronising clock…" : `Now ${new Date(now * 1000).toLocaleTimeString("en-IE", { timeZone: zone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })} ${zoneName}`}</strong></div>}
    {isCurrent && (liveError || live?.warning || quote?.warning) && <p className="chart-source-note" role="status">{[liveError, live?.warning, quote?.warning].filter(Boolean).join(" ")}</p>}
    {intradayUnavailable ? <div className="chart-data-empty" role="status"><span>{error ? "1D prices are unavailable" : session ? "No five-minute prices found" : isCurrent ? "Loading the latest available price…" : "Loading the latest completed session…"}</span><p>{error ? `${error.message}${error.retryAt ? ` Retrying automatically at ${new Date(error.retryAt).toLocaleTimeString("en-IE")}.` : ""}` : session ? `Not enough prices were returned for ${session.sessionDate}.` : isCurrent ? "The current-time view combines recent prices with quote updates. The clock continues while markets are closed." : "The session view shows actual five-minute prices from the latest completed trading session."}</p>{error && !error.retryAt && <button className="text-button" onClick={() => setRetry(value => value + 1)}>Retry 1D chart</button>}<button className="text-button" onClick={() => onRangeChange("1M")}>View daily history →</button></div> : isHistory ? <InteractivePricePlot key={`${ticker}:${range}:${mode}`} ticker={ticker} candles={isCurrent ? currentCandles : candles} timeline={isCurrent ? timeline : undefined} intraday={range === "1D"} zone={zone} trades={paperTrades}/> : <svg viewBox="0 0 770 305" className="chart-svg" role="img" aria-label={`${ticker} ${range} price chart. ${label}.`} onMouseLeave={() => setHover(null)} onMouseMove={event => { const box = event.currentTarget.getBoundingClientRect(); const target = (event.clientX - box.left) / box.width * 770; setHover(coords.reduce((nearest, point, index) => Math.abs(point[0] - target) < Math.abs(coords[nearest][0] - target) ? index : nearest, 0)); }}>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#23d79b" stopOpacity=".28"/><stop offset="100%" stopColor="#23d79b" stopOpacity=".015"/></linearGradient></defs>
      {[0, 1, 2, 3, 4].map(i => <g key={i}><line x1="48" x2="750" y1={24 + i * 59.5} y2={24 + i * 59.5} className="chart-grid"/><text x="33" y={28 + i * 59.5} textAnchor="end">{money(max - i / 4 * (max - min))}</text></g>)}
      {labels.map((item, i) => <g key={i}><line x1={item.x} x2={item.x} y1="24" y2="278" className="chart-grid"/><text x={item.x} y="300" textAnchor="middle">{item.text}</text></g>)}
      {!isCurrent && <polygon points={`48,278 ${line} 750,278`} fill={`url(#${id})`}/>}
      {!isHistory && demo.map((value, i) => <rect key={i} x={47 + i / 124 * 702} y={278 - (5 + Math.abs(value % 19))} width="3.3" height={5 + Math.abs(value % 19)} fill={i % 4 === 0 ? "#d36369" : "#269a79"} opacity=".75"/>)}
      {isCurrent ? <g>{timeline.segments.map((segment, i) => <line key={i} x1={xFor(segment.from.time)} y1={yFor(segment.from.price)} x2={xFor(segment.to.time)} y2={yFor(segment.to.price)} stroke={segment.held ? "#96a6b7" : "#25d99b"} strokeWidth="2" strokeDasharray={segment.held ? "5 4" : undefined}/>)}{timeline.points.length > 0 && <circle cx={xFor(timeline.end)} cy={yFor(timeline.points[timeline.points.length - 1].price)} r="3" fill="#96a6b7"/>}</g> : <polyline points={line} fill="none" stroke="#25d99b" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round"/>}
      {hovered !== null && <g><line x1={coords[hovered][0]} x2={coords[hovered][0]} y1="24" y2="278" stroke="#829495" strokeDasharray="4 4"/><circle cx={coords[hovered][0]} cy={coords[hovered][1]} r="4" fill="#25d99b" stroke="#0e1922" strokeWidth="2"/><rect x={Math.min(615, Math.max(48, coords[hovered][0] - 62))} y="0" width="135" height="22" rx="4" fill="#243641"/><text x={Math.min(615, Math.max(48, coords[hovered][0] - 62)) + 67.5} y="15" textAnchor="middle" className="chart-tooltip">{isHistory ? `${isCurrent && plotPoints[hovered].held ? "Held · " : ""}${range === "1D" ? clockLabel(plotPoints[hovered].time) : dateLabel(plotPoints[hovered].time)} · ` : ""}${money(data[hovered])}</text></g>}
    </svg>}
    {isCurrent && isHistory && <div className="chart-source-note">Last 24 hours through now · {quote?.source ?? "Price"} updates every 30 seconds while this tab is visible. {live?.connected ? `${live.source} · Completed five-minute bars refresh every minute.` : "Alpaca intraday history is not connected."} Dashed sections carry the last known price forward; they are not new trades. Quote samples are recorded while this stock is open. Source timestamps show when trades occurred.{quote?.fetchedAt ? ` Quote checked ${fullTime(quote.fetchedAt)} ${zoneName}.` : ""}{quoteError ? " Latest quote refresh failed; showing the last available price." : ""}</div>}
    {isIntraday && !isCurrent && <div className="chart-source-note">Massive · {session?.sessionDate} · {candles.length} five-minute bars · {zoneName} time · Includes available extended-hours trades · Completed session, not live</div>}
    {isHistory && !isIntraday && !isCurrent && <div className="chart-source-note">{history?.source} · {candles.length} daily sessions · {new Date(candles[0].time * 1000).toLocaleDateString("en-IE", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" })} – {new Date(candles[candles.length - 1].time * 1000).toLocaleDateString("en-IE", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" })}{["5Y", "MAX"].includes(range) ? " · Showing available loaded history" : ""}</div>}
  </div>;
}
