"use client";

import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import Icon from "./Icon";
import { money } from "../lib/market";
import { calculateTradeGuide, parseDailyCsv, type DailyCandle, type TradeGuide } from "../lib/trade-guide";
import { DataRequestError, guideCache, loadGuide } from "../lib/client-data";

export default function SwingTradeGuide({ ticker, onHistoryLoaded }: { ticker: string; onHistoryLoaded?: (candles: DailyCandle[], source: string) => void }) {
  const [result, setResult] = useState<{ guide: TradeGuide; source: string } | null>(() => guideCache.peek(ticker) ?? null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(() => !guideCache.peek(ticker));
  const [retryAt, setRetryAt] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const id = useId();
  useEffect(() => () => controller.current?.abort(), []);

  const analyse = useCallback(async (force = false) => {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setLoading(true); setError(""); setRetryAt(0);
    try {
      const data = await loadGuide(ticker, force);
      if (request.signal.aborted) return;
      setResult({ guide: data.guide, source: data.source });
      if (data.guide.status !== "insufficient-data" && Array.isArray(data.candles) && data.candles.length) onHistoryLoaded?.(data.candles, data.source);
    } catch (issue) {
      if (!request.signal.aborted) {
        setError(issue instanceof Error ? issue.message : "Price history is unavailable. Try importing a daily-price CSV.");
        if (issue instanceof DataRequestError && issue.retryAfter) setRetryAt(Date.now() + issue.retryAfter * 1000);
      }
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, [ticker, onHistoryLoaded]);

  useEffect(() => {
    const timer = setTimeout(() => { void analyse(); }, 0);
    return () => { clearTimeout(timer); controller.current?.abort(); };
  }, [analyse]);
  useEffect(() => {
    if (!retryAt) return;
    const timer = setTimeout(() => { void analyse(); }, Math.max(0, retryAt - Date.now()));
    return () => clearTimeout(timer);
  }, [retryAt, analyse]);

  async function importHistory(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setLoading(true); setError(""); setRetryAt(0); setResult(null);
    try {
      if (file.size > 1024 * 1024) throw new Error("Choose a CSV smaller than 1 MB.");
      const candles = parseDailyCsv(await file.text(), ticker);
      if (request.signal.aborted) return;
      const guide = calculateTradeGuide(candles);
      setResult({ guide, source: `Imported CSV · ${file.name}` });
      if (guide.status !== "insufficient-data") onHistoryLoaded?.(candles, "Imported CSV");
    } catch (issue) {
      if (!request.signal.aborted) setError(issue instanceof Error ? issue.message : "This CSV could not be read.");
    } finally { if (!request.signal.aborted) setLoading(false); }
  }

  const guide = result?.guide;
  const plan = guide?.plan;
  const levels = guide?.referenceLevels;
  const indicators = guide?.indicators;
  const referenceOnly = guide?.status === "no-setup";
  const unavailable = loading ? "Analysing…" : error ? "Unavailable" : guide?.status === "insufficient-data" ? "Insufficient data" : !guide ? "Run analysis" : "Not found";
  const stateLabel = loading ? "Analysing daily prices" : error ? "History unavailable" : guide?.status === "setup" ? plan?.nearEntry ? "Near entry zone" : "Wait for a pullback" : guide?.status === "no-setup" ? "No qualifying buy setup" : "Daily history needed";
  return <section className="panel trade-guide-panel" aria-labelledby={`${id}-title`} aria-busy={loading}>
    <div className="trade-guide-heading">
      <div className="trade-guide-title"><span className="trade-guide-icon"><Icon name="chart" size={20}/></span><div><h2 id={`${id}-title`}>Swing Trade Guide <span>{ticker}</span></h2><p>Massive daily prices · Estimated buy & sell zones · Days to weeks</p></div></div>
      <div className="trade-guide-actions"><span className={`guide-status ${plan ? "has-setup" : ""}`} role="status"><span/>{stateLabel}</span><button className="primary-button" onClick={() => { void analyse(true); }} disabled={loading || !!retryAt}><Icon name="refresh" size={13} className={loading ? "spinning" : ""}/>{loading ? "Analysing…" : retryAt ? "Waiting for rate limit…" : `Refresh ${ticker}`}</button></div>
    </div>

    {referenceOnly && <div className="guide-message guide-reference-notice"><Icon name="info" size={17}/><p><strong>Reference levels only — no qualifying trade.</strong> These zones come from daily support and resistance. The reasons below explain why this stock does not meet the entry rules.</p></div>}
    <div className={`trade-targets ${referenceOnly ? "reference-only" : ""}`}>
      <div className="trade-target buy-target"><span><Icon name="arrow" size={13}/>{referenceOnly ? "Buy zone · reference only" : "Estimated buy zone"}</span><strong className={!levels?.buy ? "target-empty" : ""}>{levels?.buy ? `$${money(levels.buy.low)} – $${money(levels.buy.high)}` : unavailable}</strong><small>{guide && !levels?.buy ? "No valid nearby support zone" : "Near confirmed daily support"}</small></div>
      <div className="trade-target sell-target"><span><Icon name="arrow" size={13}/>{referenceOnly ? "Sell zone · reference only" : "Estimated sell zone"}</span><strong className={!levels?.sell ? "target-empty" : ""}>{levels?.sell ? `$${money(levels.sell.low)} – $${money(levels.sell.high)}` : unavailable}</strong><small>{guide && !levels?.sell ? "No confirmed overhead resistance" : "Area near confirmed daily resistance"}</small></div>
      <div className="trade-target stop-target"><span><Icon name="filter" size={13}/>Stop-loss reference</span><strong className={levels?.stop == null ? "target-empty" : ""}>{levels?.stop != null ? `$${money(levels.stop)}` : unavailable}</strong><small>1.5 × daily ATR below support</small></div>
      <div className="trade-target ratio-target"><span><Icon name="chart" size={13}/>Potential reward / risk</span><strong className={levels?.rewardRisk == null ? "target-empty" : ""}>{levels?.rewardRisk != null ? `${levels.rewardRisk.toFixed(2)} : 1` : guide?.indicators ? "Not calculable" : unavailable}</strong><small>{levels?.rewardRisk != null && levels.rewardRisk < 2 ? "Below the 2:1 entry minimum" : "Uses highest entry & lowest target"}</small></div>
    </div>

    {error && <div className="guide-message guide-error" role="alert"><Icon name="info" size={17}/><p>{error}{retryAt ? ` Retrying automatically at ${new Date(retryAt).toLocaleTimeString("en-IE", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}.` : ""}</p></div>}
    {guide ? <div className="guide-analysis">
      <div className="guide-reasons"><strong>{guide.status === "setup" ? "Why this setup qualifies" : guide.status === "no-setup" ? "Why the rules say wait" : "More data is needed"}</strong><ul>{guide.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>{plan && <p className="guide-entry-note">{plan.nearEntry ? "The last daily close is inside the estimated entry zone. Check a fresh quote before acting." : "The last daily close is above the entry zone. This model waits for a pullback; it does not suggest buying at the displayed dashboard price."}</p>}</div>
      {indicators && <dl className="guide-indicators"><div><dt>20-day average</dt><dd>${money(indicators.sma20)}</dd></div><div><dt>50-day average</dt><dd>${money(indicators.sma50)}</dd></div><div><dt>Daily ATR (14)</dt><dd>${money(indicators.atr)}</dd></div><div><dt>RSI (14)</dt><dd>{indicators.rsi.toFixed(1)}</dd></div><div><dt>Support</dt><dd>{indicators.support !== null ? `$${money(indicators.support)}` : "Not found"}</dd></div><div><dt>Resistance</dt><dd>{indicators.resistance !== null ? `$${money(indicators.resistance)}` : "Not found"}</dd></div></dl>}
    </div> : !error && <div className="guide-message"><Icon name="info" size={17}/><p>{loading ? "Checking completed daily sessions, trend, momentum, and price levels…" : `Load at least 60 recent daily sessions for ${ticker}. Estimates use actual daily history, independently of the sample dashboard chart.`}</p></div>}

    {result && guide?.asOf && <div className="guide-provenance"><span>{result.source}</span><span>{guide.sessions} completed sessions · Last close ${money(guide.close ?? 0)} · {new Date(guide.asOf * 1000).toLocaleDateString("en-IE", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" })} · USD</span></div>}

    <details className="guide-import"><summary>Have daily price history? Import a CSV <Icon name="chevron" size={13}/></summary><div><p>Choose daily prices for <strong>{ticker}</strong> with Date, Open, High, Low, and Close columns. Use YYYY-MM-DD dates and consistently split-adjusted prices. A Symbol or Ticker column, if included, must match {ticker}; otherwise, confirm the file belongs to this stock. Today’s row is excluded. The latest completed session must be within seven days.</p><div className="guide-import-action"><button className="refresh-button" disabled={loading} onClick={() => fileInput.current?.click()}><Icon name="plus" size={14}/>Choose daily CSV</button><span>Processed in your browser · Never uploaded</span></div><input ref={fileInput} type="file" accept=".csv,text/csv" onChange={importHistory} aria-label={`Import daily OHLC prices for ${ticker}`} className="guide-file-input"/></div></details>

    <details className="guide-method"><summary>How these estimates are calculated <Icon name="chevron" size={13}/></summary><div><p>This experimental, unbacktested model looks for long-side pullbacks. It requires the close and 20-day moving average to be at or above the 50-day average, and RSI between 35 and 70. It identifies local lows and highs in the last 60 sessions, confirmed by two sessions on each side. Support must be within three ATRs below the close; resistance must be at least 0.25 ATR above it.</p><p>The buy band is support − 0.1 ATR to support + 0.25 ATR. The sell band is resistance − 0.25 ATR to resistance. The stop reference is support − 1.5 ATR. Rounded prices must offer at least 2:1 potential reward/risk using the highest entry and lowest sell price to qualify for a trade. Calculated reference levels remain visible when trend, momentum, or reward/risk rules fail, clearly labelled as reference only. Missing levels are not invented; invalid or stale history produces no zones. ATR and RSI use 14-session Wilder smoothing.</p><p>These are research estimates, not a guarantee of value or profit. Targets exclude fees and taxes; stop orders can fill below their reference after gaps. Earnings, liquidity, and fundamentals are not assessed. Review current prices and company events before making a decision.</p><div className="guide-source-links"><span>Indicator background:</span><a href="https://www.fidelity.com/learning-center/trading-investing/technical-analysis/technical-indicator-guide/atr" target="_blank" rel="noopener noreferrer">ATR <Icon name="arrow" size={11}/></a><a href="https://www.fidelity.com/learning-center/trading-investing/technical-analysis/technical-indicator-guide/RSI" target="_blank" rel="noopener noreferrer">RSI <Icon name="arrow" size={11}/></a><a href="https://www.fidelity.com/learning-center/trading-investing/technical-analysis/support-and-resistance" target="_blank" rel="noopener noreferrer">Support & resistance <Icon name="arrow" size={11}/></a></div></div></details>
    <div className="guide-footer"><span><span className="status-dot"/>End-of-day research · Experimental rules</span><span>No targets from sample data · No automatic trading</span></div>
  </section>;
}
