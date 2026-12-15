export type PriceObservation = { time: number; price: number; source: "bar" | "quote"; provider?: string };
export type MarketState = "open" | "pre-market" | "after-hours" | "closed" | "unknown";
export type MarketStatus = { state: MarketState; checkedAt: number };
type Candle = { time: number; close: number; provider?: string };
type QuoteValue = { t: number; c: number; source?: string };

export function appendQuote(previous: PriceObservation[], quote: QuoteValue, now = Date.now() / 1000): PriceObservation[] {
  if (!Number.isFinite(quote.c) || quote.c <= 0 || !Number.isFinite(quote.t) || quote.t <= 0 || quote.t > now + 5) return previous;
  const last = previous[previous.length - 1];
  if (last && quote.t < last.time) return previous;
  if (last?.time === quote.t && last.price === quote.c) return previous;
  const next = { time: quote.t, price: quote.c, source: "quote" as const, ...(quote.source ? { provider: quote.source } : {}) };
  return [...(last?.time === quote.t ? previous.slice(0, -1) : previous), next].slice(-2000);
}

export function normalizeMarketStatus(data: unknown, checkedAt = Date.now() / 1000): MarketStatus {
  if (!data || typeof data !== "object") return { state: "unknown", checkedAt };
  const value = data as Record<string, unknown>;
  const state: MarketState = value.earlyHours === true ? "pre-market" : value.afterHours === true ? "after-hours" : value.market === "open" ? "open" : value.market === "closed" ? "closed" : "unknown";
  return { state, checkedAt };
}

export type TimelinePoint = PriceObservation & { held: boolean; originalTime: number };
export type TimelineSegment = { from: TimelinePoint; to: TimelinePoint; held: boolean };

/** Held points extend the clock only. Their original source time is never changed. */
export function currentTimeline(candles: Candle[], quotes: PriceObservation[], now: number, windowSeconds = 86400) {
  const start = now - windowSeconds;
  const bars: PriceObservation[] = candles.filter(candle => Number.isFinite(candle.close) && candle.close > 0 && Number.isFinite(candle.time) && candle.time + 300 <= now).map(candle => ({ time: candle.time + 300, price: candle.close, source: "bar", ...(candle.provider ? { provider: candle.provider } : {}) }));
  const lastBarTime = Math.max(0, ...bars.map(bar => bar.time));
  const samples = quotes.filter(point => point.source === "quote" && Number.isFinite(point.price) && point.price > 0 && point.time > lastBarTime && point.time <= now);
  const observations = [...new Map([...bars, ...samples].sort((a, b) => a.time - b.time).map(point => [point.time, point])).values()];
  const last = observations[observations.length - 1] ?? null;
  const anchor = observations.filter(point => point.time <= start).at(-1);
  const visible = observations.filter(point => point.time > start);
  const points: TimelinePoint[] = [];
  const segments: TimelineSegment[] = [];
  if (anchor) points.push({ ...anchor, time: start, held: true, originalTime: anchor.time });
  for (const observation of visible) {
    const next: TimelinePoint = { ...observation, held: false, originalTime: observation.time };
    const previous = points[points.length - 1];
    if (previous) {
      const continuous = !previous.held && previous.source === next.source && next.time - previous.time <= (next.source === "bar" ? 600 : 90);
      if (continuous) segments.push({ from: previous, to: next, held: false });
      else {
        const held = { ...previous, time: next.time, held: true };
        segments.push({ from: previous, to: held, held: true });
        if (held.price !== next.price) segments.push({ from: held, to: next, held: false });
      }
    }
    points.push(next);
  }
  const tail = points[points.length - 1];
  if (tail && tail.time < now) {
    const held = { ...tail, time: now, held: true };
    segments.push({ from: tail, to: held, held: true });
    points.push(held);
  }
  return { start, end: now, points, segments, last };
}

/** Hovering a closed interval shows its held price, never a later reopening price. */
export function timelineObservationAt(timeline: ReturnType<typeof currentTimeline>, time: number): TimelinePoint | null {
  if (!timeline.points.length || time < timeline.points[0].time) return null;
  const held = timeline.segments.find(segment => segment.held && time >= segment.from.time && time < segment.to.time);
  if (held) return { ...held.from, time, held: true };
  return timeline.points.reduce((nearest, point) => Math.abs(point.time - time) < Math.abs(nearest.time - time) ? point : nearest, timeline.points[0]);
}
