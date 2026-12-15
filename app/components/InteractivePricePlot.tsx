"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { DailyCandle } from "../lib/trade-guide";
import type { currentTimeline } from "../lib/live-market";
import { timelineObservationAt } from "../lib/live-market";
import type { PaperTrade } from "../lib/paper-trading";
import { chartViewport, zoomChart } from "../lib/chart-viewport";
import { money } from "../lib/market";

type Props = { ticker: string; candles: DailyCandle[]; timeline?: ReturnType<typeof currentTimeline>; intraday: boolean; zone: string; trades?: PaperTrade[] };
export default function InteractivePricePlot({ ticker, candles, timeline, intraday, zone, trades = [] }: Props) {
  const id = useId().replace(/:/g, "");
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; end: number; span: number; width: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [viewEnd, setViewEnd] = useState<number | null>(null);
  const [style, setStyle] = useState<"auto" | "line" | "candles">("auto");
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [selectedTrade, setSelectedTrade] = useState<string | null>(null);
  const interval = intraday ? 300 : 86400;
  const fullStart = timeline?.start ?? (candles[0]?.time ?? 0) - interval / 2;
  const fullEnd = timeline?.end ?? (candles.at(-1)?.time ?? fullStart + interval) + interval / 2;
  const minimumSpan = intraday ? 1200 : 3 * 86400;
  const view = useMemo(() => chartViewport(fullStart, fullEnd, zoom, viewEnd, minimumSpan), [fullStart, fullEnd, zoom, viewEnd, minimumSpan]);
  const showCandles = style === "candles" || (style === "auto" && view.zoom > 1.01);
  const visibleCandles = candles.filter(candle => candle.time + (intraday ? 300 : 0) >= view.start && candle.time <= view.end && (!timeline || candle.time + 300 <= timeline.end));
  const visibleSegments = timeline?.segments.filter(segment => segment.to.time >= view.start && segment.from.time <= view.end) ?? [];
  const candleTime = (candle: DailyCandle) => candle.time + (intraday ? 150 : 0);
  const pan = (direction: number) => { setViewEnd(Math.min(fullEnd, view.end + direction * view.span * .35)); setHoverTime(null); };
  const reset = () => { setZoom(1); setViewEnd(null); setHoverTime(null); };
  const zoomAt = useCallback((factor: number, pointer = 1) => {
    const next = zoomChart(view, factor, pointer);
    setZoom(next.zoom); setViewEnd(next.end >= fullEnd - 1 ? null : next.end); setHoverTime(null);
  }, [view, fullEnd]);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const box = svg.getBoundingClientRect();
      const fraction = ((event.clientX - box.left) / box.width * 770 - 48) / 702;
      zoomAt(view.zoom * (event.deltaY < 0 ? 1.35 : 1 / 1.35), fraction);
    };
    svg.addEventListener("wheel", wheel, { passive: false });
    return () => svg.removeEventListener("wheel", wheel);
  }, [zoomAt, view.zoom]);
  const extrema = showCandles ? visibleCandles.flatMap(candle => [candle.low, candle.high]) : visibleCandles.map(candle => candle.close);
  // A viewport can consist entirely of a held price across a closed period.
  if (timeline) extrema.push(...visibleSegments.flatMap(segment => [segment.from.price, segment.to.price]));
  const low = extrema.length ? Math.min(...extrema) : 0;
  const high = extrema.length ? Math.max(...extrema) : 1;
  const padding = Math.max((high - low) * .13, high * .001, .001);
  const min = low - padding, max = high + padding;
  const xFor = (time: number) => 48 + (time - view.start) / view.span * 702;
  const yFor = (value: number) => 24 + (max - value) / (max - min) * 238;
  const stamp = (time: number) => new Date(time * 1000).toLocaleString("en-IE", { timeZone: intraday ? zone : "UTC", day: "numeric", month: "short", ...(intraday ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" as const } : {}) });
  const nearestCandle = hoverTime === null || !visibleCandles.length ? null : visibleCandles.reduce((nearest, candle) => Math.abs(candleTime(candle) - hoverTime) < Math.abs(candleTime(nearest) - hoverTime) ? candle : nearest, visibleCandles[0]);
  const nearestPoint = hoverTime === null || !timeline ? null : timelineObservationAt(timeline, hoverTime);
  const visibleTrades = trades.filter(trade => trade.time >= view.start && trade.time <= view.end);
  const activeTrade = trades.find(trade => trade.id === selectedTrade);
  const candleWidth = Math.max(1.4, Math.min(14, interval / view.span * 702 * .65));
  const line = candles.map(candle => `${xFor(candle.time)},${yFor(candle.close)}`).join(" ");
  const hoverPrice = showCandles ? nearestCandle?.close : timeline ? nearestPoint?.price : nearestCandle?.close;
  const hoverX = showCandles ? nearestCandle ? xFor(candleTime(nearestCandle)) : null : nearestPoint ? xFor(nearestPoint.time) : nearestCandle ? xFor(nearestCandle.time) : null;
  return <div className="interactive-plot">
    <div className="plot-controls"><div className="plot-style" aria-label="Chart style">{(["auto", "line", "candles"] as const).map(item => <button key={item} aria-pressed={style === item} className={style === item ? "active" : ""} onClick={() => { setStyle(item); setHoverTime(null); }}>{item === "auto" ? "Auto" : item === "line" ? "Line" : "Candles"}</button>)}</div><div className="plot-zoom"><button aria-label="Pan chart earlier" onClick={() => pan(-1)} disabled={view.start <= fullStart + 1}>←</button><button aria-label="Zoom out" onClick={() => zoomAt(view.zoom / 2)} disabled={view.zoom <= 1}>−</button><span aria-live="polite">{view.zoom.toFixed(1)}×</span><button aria-label="Zoom in" onClick={() => zoomAt(view.zoom * 2)} disabled={view.zoom >= view.maxZoom}>+</button><button aria-label="Pan chart later" onClick={() => pan(1)} disabled={view.end >= fullEnd - 1}>→</button><button className="plot-reset" onClick={reset}>Reset</button></div></div>
    <div className="plot-readout" aria-live="off">{showCandles && nearestCandle ? <><strong>{stamp(nearestCandle.time)}</strong><span>O {money(nearestCandle.open)}</span><span>H {money(nearestCandle.high)}</span><span>L {money(nearestCandle.low)}</span><span className={nearestCandle.close >= nearestCandle.open ? "positive" : "negative"}>C {money(nearestCandle.close)}</span></> : hoverTime !== null && hoverPrice !== undefined ? <><strong>{stamp(nearestPoint?.time ?? nearestCandle?.time ?? hoverTime)}</strong><span>{nearestPoint?.held ? "Held price" : "Price"} ${money(hoverPrice)}</span>{nearestPoint?.held && <span>From {stamp(nearestPoint.originalTime)}</span>}</> : <><strong>{showCandles ? `${intraday ? "5-minute" : "Daily"} candlesticks` : "Price line"}</strong><span>{style === "auto" ? "Zoom in to reveal candles" : "Drag to pan"} · Ctrl/⌘ + scroll to zoom</span></>}</div>
    <svg ref={svgRef} viewBox="0 0 770 305" className="chart-svg interactive-chart-svg" role="img" tabIndex={0} aria-label={`${ticker} interactive ${showCandles ? "candlestick" : "line"} chart. ${view.zoom.toFixed(1)} times zoom. Use plus and minus to zoom, arrow keys to pan, and zero to reset.`}
      onKeyDown={event => { if (["+", "=", "-", "ArrowLeft", "ArrowRight", "0"].includes(event.key)) { event.preventDefault(); if (event.key === "+" || event.key === "=") zoomAt(view.zoom * 2); else if (event.key === "-") zoomAt(view.zoom / 2); else if (event.key === "0") reset(); else pan(event.key === "ArrowLeft" ? -1 : 1); } }}
      onPointerDown={event => { if (event.button !== 0) return; const box = event.currentTarget.getBoundingClientRect(); drag.current = { x: event.clientX, end: view.end, span: view.span, width: box.width * 702 / 770 }; event.currentTarget.setPointerCapture(event.pointerId); }}
      onPointerUp={event => { drag.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => { if (!drag.current) setHoverTime(null); }}
      onPointerMove={event => { const held = drag.current; if (held) { setViewEnd(Math.max(fullStart + held.span, Math.min(fullEnd, held.end - (event.clientX - held.x) / held.width * held.span))); setHoverTime(null); return; } const box = event.currentTarget.getBoundingClientRect(); const fraction = Math.max(0, Math.min(1, ((event.clientX - box.left) / box.width * 770 - 48) / 702)); setHoverTime(view.start + fraction * view.span); }}>
      <defs><clipPath id={id}><rect x="48" y="23" width="702" height="256"/></clipPath><linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#25d99b" stopOpacity=".2"/><stop offset="100%" stopColor="#25d99b" stopOpacity="0"/></linearGradient></defs>
      {[0, 1, 2, 3, 4].map(i => <g key={i}><line x1="48" x2="750" y1={24 + i * 59.5} y2={24 + i * 59.5} className="chart-grid"/><text x="40" y={28 + i * 59.5} textAnchor="end">{money(max - i / 4 * (max - min))}</text></g>)}
      {Array.from({ length: 5 }, (_, i) => { const time = view.start + view.span * i / 4; return <g key={i}><line x1={xFor(time)} x2={xFor(time)} y1="24" y2="278" className="chart-grid"/><text x={xFor(time)} y="300" textAnchor={i === 0 ? "start" : i === 4 ? "end" : "middle"}>{stamp(time)}</text></g>; })}
      <g clipPath={`url(#${id})`}>
        {timeline ? visibleSegments.filter(segment => !showCandles || segment.held || segment.from.source === "quote").map((segment, i) => <line key={i} x1={xFor(segment.from.time)} x2={xFor(segment.to.time)} y1={yFor(segment.from.price)} y2={yFor(segment.to.price)} stroke={segment.held ? "#96a6b7" : "#25d99b"} strokeWidth="2" strokeDasharray={segment.held ? "5 4" : undefined}/>) : !showCandles && <><polygon points={`${xFor(candles[0]?.time ?? view.start)},278 ${line} ${xFor(candles.at(-1)?.time ?? view.end)},278`} fill={`url(#${id}-fill)`}/><polyline points={line} fill="none" stroke="#25d99b" strokeWidth="2" strokeLinejoin="round"/></>}
        {showCandles && visibleCandles.map(candle => { const x = xFor(candleTime(candle)); const top = yFor(Math.max(candle.open, candle.close)); const bottom = yFor(Math.min(candle.open, candle.close)); const color = candle.close >= candle.open ? "#25d99b" : "#f06b73"; return <g key={candle.time} data-candle-time={candle.time}><line x1={x} x2={x} y1={yFor(candle.high)} y2={yFor(candle.low)} stroke={color} strokeWidth="1.3"/><rect x={x - candleWidth / 2} y={top} width={candleWidth} height={Math.max(1.3, bottom - top)} fill={color} rx=".5"/></g>; })}
        {timeline?.points.at(-1) && <circle cx={xFor(timeline.end)} cy={yFor(timeline.points.at(-1)!.price)} r="3" fill="#96a6b7"/>}
        {visibleTrades.map((trade, i) => { const x = xFor(trade.time), y = 253 - i % 3 * 18; return <g key={trade.id} className="paper-chart-marker" role="button" tabIndex={0} aria-label={`Paper ${trade.side} ${trade.quantity} ${trade.ticker} at ${trade.price} dollars`} onPointerDown={event => event.stopPropagation()} onClick={() => setSelectedTrade(trade.id)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); setSelectedTrade(trade.id); } }}><title>{`Paper ${trade.side.toUpperCase()} · ${trade.quantity} shares at $${trade.price} · ${stamp(trade.time)}`}</title><circle cx={x} cy={y} r="7" fill={trade.side === "buy" ? "#25d99b" : "#f06b73"}/><text x={x} y={y + 2.5} textAnchor="middle" className="paper-marker-letter">{trade.side === "buy" ? "B" : "S"}</text></g>; })}
        {hoverX !== null && hoverPrice !== undefined && <g pointerEvents="none"><line x1={hoverX} x2={hoverX} y1="24" y2="278" stroke="#8f9daf" strokeDasharray="4 4"/><circle cx={hoverX} cy={yFor(hoverPrice)} r="3.5" fill="#25d99b" stroke="#141f2b" strokeWidth="2"/></g>}
      </g>
      {showCandles && !visibleCandles.length && <text x="400" y="55" textAnchor="middle">No completed candles here · pan to a trading period</text>}
    </svg>
    <div className="plot-navigation"><span>{stamp(view.start)} — {stamp(view.end)}</span><label>Zoom<input aria-label="Chart zoom level" type="range" min="1" max={Math.max(1, view.maxZoom)} step="0.1" value={view.zoom} onChange={event => zoomAt(Number(event.target.value))}/></label></div>
    {activeTrade && <div className="plot-trade-detail" role="status"><span className={activeTrade.side === "buy" ? "positive" : "negative"}>Paper {activeTrade.side.toUpperCase()} · {activeTrade.quantity} {activeTrade.ticker} at ${money(activeTrade.price)}</span><span>{stamp(activeTrade.time)} · {activeTrade.source}</span><button aria-label="Dismiss paper trade detail" onClick={() => setSelectedTrade(null)}>×</button></div>}
    {visibleTrades.length > 0 && <div className="chart-source-note">B / S markers are your paper buys and sells. Select a marker to inspect the entry.</div>}
  </div>;
}
