"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Icon from "./Icon";
import { money, percent, type Quote, type Stock } from "../lib/market";
import type { EuroRate } from "../lib/exchange-rate";
import { loadQuote, loadEuroRate } from "../lib/client-data";
import { addPaperTrade, editPaperTrade, paperEuroCostCents, valuePaperPosition, fundPaperAccount, newPaperAccount, PAPER_STORAGE_KEY, paperPortfolio, tradeValueCents, valuePaperPortfolio, type PaperAccount, type PaperTrade } from "../lib/paper-trading";

const shares = (quantity: number) => quantity.toLocaleString("en-US", { maximumFractionDigits: 8 });
const dollars = (cents: number | null) => cents === null ? "Awaiting prices" : `$${money(cents / 100)}`;
const euros = (cents: number | null) => cents === null ? "Awaiting FX data" : `€${money(cents / 100)}`;
const dateInput = (time?: number) => { const now = time === undefined ? new Date() : new Date(time * 1000); return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

type Props = { stock: Stock; quotes: Record<string, Quote>; account: PaperAccount | null; ready: boolean; storageMessage: string; update: (change: (account: PaperAccount | null) => PaperAccount) => void; onSelect: (ticker: string, name: string) => void };
export default function PaperTrading({ stock, quotes, account, ready, storageMessage, update, onSelect }: Props) {
  const ticketRef = useRef<HTMLFormElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [purchaseFx, setPurchaseFx] = useState("");
  const [feeCurrency, setFeeCurrency] = useState<"USD" | "EUR">("USD");
  const [euroRate, setEuroRate] = useState<EuroRate | null>(null);
  const [fxError, setFxError] = useState("");
  const [comparisonFx, setComparisonFx] = useState<string | null>(null);
  const editing = account?.trades.find(trade => trade.id === editingId);
  const ticket = editing ?? stock;
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try { const rate = await loadEuroRate(); if (!cancelled) { setEuroRate(rate); setFxError(""); } }
      catch (issue) { if (!cancelled) setFxError(issue instanceof Error ? issue.message : "EUR reference rates are unavailable."); }
    };
    void load();
    const interval = setInterval(() => { if (!document.hidden) void load(); }, 60 * 60000);
    return () => { cancelled = true; clearInterval(interval); };
  }, []);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [entry, setEntry] = useState<"quote" | "manual">("quote");
  const [sizeMode, setSizeMode] = useState<"cash" | "shares">("cash");
  const [size, setSize] = useState("100");
  const [manualPrice, setManualPrice] = useState("");
  const [executedAt, setExecutedAt] = useState("");
  const [fee, setFee] = useState("0");
  const [funds, setFunds] = useState("1000");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [marks, setMarks] = useState<Record<string, Quote>>({});
  const [pricesFailed, setPricesFailed] = useState(false);
  const [historyLimit, setHistoryLimit] = useState(10);
  const portfolio = account ? paperPortfolio(account) : null;
  const heldSymbols = portfolio?.positions.map(position => position.ticker).sort().join(",") ?? "";
  useEffect(() => {
    let cancelled = false, pending = false;
    async function refresh() {
      if (pending || document.hidden || !heldSymbols) return;
      pending = true;
      const results = await Promise.allSettled(heldSymbols.split(",").map(async ticker => ({ ticker, quote: await loadQuote(ticker) })));
      if (!cancelled) {
        const next: Record<string, Quote> = {};
        for (const result of results) if (result.status === "fulfilled") next[result.value.ticker] = result.value.quote;
        setMarks(previous => ({ ...previous, ...next }));
        setPricesFailed(results.some(result => result.status === "rejected"));
      }
      pending = false;
    }
    void refresh();
    const timer = setInterval(() => { void refresh(); }, 60000);
    const visible = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", visible);
    return () => { cancelled = true; clearInterval(timer); document.removeEventListener("visibilitychange", visible); };
  }, [heldSymbols]);
  const available: Record<string, Quote> = { ...marks };
  for (const [ticker, quote] of Object.entries(quotes)) if (!available[ticker] || quote.t >= available[ticker].t) available[ticker] = quote;
  const quote = available[ticket.ticker];
  const price = entry === "manual" ? Number(manualPrice) : quote?.c ?? 0;
  const quantity = price > 0 && Number(size) > 0 ? sizeMode === "shares" ? Number(size) : Math.floor(Number(size) / price * 1e8) / 1e8 : 0;
  const value = tradeValueCents({ quantity, price });
  const fxRate = purchaseFx.trim() ? Number(purchaseFx) : undefined;
  const originalFeeCents = Math.round(Number(fee) * 100);
  const feeCents = feeCurrency === "EUR" ? Math.round(originalFeeCents * (fxRate ?? 0)) : originalFeeCents;
  const euroCost = side === "sell" && fxRate && Number.isFinite(fxRate) ? Math.round(quantity * price / fxRate * 100) - (feeCurrency === "EUR" ? originalFeeCents : Math.round(feeCents / fxRate)) : paperEuroCostCents({ quantity, price, feeCents, fxRate, feeCurrency, originalFeeCents });
  const currentFx = account?.eurUsdOverride?.rate ?? euroRate?.rate;
  const total = side === "buy" ? value + feeCents : value - feeCents;
  const valued = account ? valuePaperPortfolio(account, Object.fromEntries(Object.entries(available).map(([ticker, quote]) => [ticker, quote.c]))) : null;
  const held = portfolio?.positions.find(position => position.ticker === ticket.ticker);

  function handleSubmit(event: FormEvent) {
    event.preventDefault(); setError(""); setNotice("");
    try {
      if (!account) throw new Error("Start a paper portfolio first.");
      if (entry === "quote" && !quote) throw new Error("Wait for a quote, or enter the price from your actual trade.");
      if (!Number.isFinite(Number(fee)) || Number(fee) < 0) throw new Error("Fees must be zero or a positive amount.");
      if (editingId && !editing) throw new Error("The trade being edited no longer exists. Cancel and reopen the journal.");
      if (feeCurrency === "EUR" && (!fxRate || !Number.isFinite(fxRate))) throw new Error("Enter the purchase FX rate shown on your trade confirmation for the EUR fee.");
      const time = entry === "manual" ? editing && executedAt === dateInput(editing.time) ? editing.time : new Date(executedAt).getTime() / 1000 : new Date().getTime() / 1000;
      const trade: PaperTrade = { id: editing?.id ?? crypto.randomUUID(), ticker: ticket.ticker, name: ticket.name, side, quantity, price, feeCents, time, source: entry === "manual" ? "Entered trade price" : quote.source ?? "Available quote", feeCurrency, originalFeeCents, ...(fxRate !== undefined ? { fxRate } : {}), ...(entry === "quote" ? { quoteTime: quote.t } : {}) };
      update(previous => { if (!previous) throw new Error("The paper portfolio is unavailable."); return editingId ? editPaperTrade(previous, trade) : addPaperTrade(previous, trade); });
      setNotice(editingId ? `${ticket.ticker} trade corrected. Cash, cost basis and returns have been recalculated.` : `Paper ${side}: ${shares(quantity)} ${ticket.ticker} at $${money(price)}. ${dollars(total)} ${side === "buy" ? "deducted from" : "added to"} virtual cash.`);
      if (editingId) clearEdit();
    } catch (issue) { setError(issue instanceof Error ? issue.message : "This paper trade could not be recorded."); }
  }
  function clearEdit() {
    setEditingId(null); setEntry("quote"); setPurchaseFx(""); setFeeCurrency("USD"); setFee("0"); setSide("buy"); setSizeMode("cash"); setSize("100"); setManualPrice(""); setExecutedAt("");
  }
  function startEdit(trade: PaperTrade) {
    setEditingId(trade.id); setSide(trade.side); setEntry("manual"); setSizeMode("shares"); setSize(String(trade.quantity)); setManualPrice(String(trade.price)); setExecutedAt(dateInput(trade.time)); setPurchaseFx(trade.fxRate === undefined ? "" : String(trade.fxRate)); setFeeCurrency(trade.feeCurrency ?? "USD"); setFee(String((trade.feeCurrency === "EUR" ? trade.originalFeeCents ?? 0 : trade.feeCents) / 100)); setError(""); setNotice(""); ticketRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function handleComparisonFx(event: FormEvent) {
    event.preventDefault(); setError("");
    try {
      const rate = Number(comparisonFx ?? currentFx);
      update(previous => { if (!previous) throw new Error("The paper portfolio is unavailable."); return { ...previous, eurUsdOverride: { rate, asOf: new Date().getTime() / 1000 } }; });
      setNotice("EUR comparison now uses the exchange rate you entered.");
    } catch (issue) { setError(issue instanceof Error ? issue.message : "The exchange rate could not be saved."); }
  }
  function addCash(event: FormEvent) {
    event.preventDefault(); setError("");
    try { update(previous => fundPaperAccount(previous ?? newPaperAccount(), Number(funds))); setNotice(`${dollars(Math.round(Number(funds) * 100))} in virtual cash added.`); }
    catch (issue) { setError(issue instanceof Error ? issue.message : "Virtual cash could not be added."); }
  }
  function backup() {
    try {
      const raw = account ? JSON.stringify(account, null, 2) : localStorage.getItem(PAPER_STORAGE_KEY) ?? "{}";
      const url = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
      const link = document.createElement("a"); link.href = url; link.download = "marketmap-paper-portfolio.json"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError("The paper portfolio could not be downloaded."); }
  }
  const recent = account ? [...account.trades].sort((a, b) => b.time - a.time) : [];
  return <section className="panel paper-panel" aria-labelledby="paper-heading">
    <div className="paper-heading"><div><span className="eyebrow">PRACTISE YOUR STRATEGY</span><h2 id="paper-heading">Your paper portfolio <span className="paper-badge">Virtual money</span></h2><p>Record the trades you make, or try a new idea. Starts with $10,000 in virtual USD.</p></div><button className="text-button" onClick={backup} disabled={!ready}>Download backup <Icon name="arrow" size={13}/></button></div>
    {storageMessage && <p className="paper-message" role="status">{storageMessage}</p>}
    {!ready ? <p className="paper-message">Loading your saved paper portfolio…</p> : !account ? <div className="paper-message"><p>Your saved portfolio has been left untouched. Download a backup above, then start again if needed.</p><button className="text-button" onClick={() => setConfirmReset(true)}>Start a new paper portfolio</button></div> : <>
      <div className="paper-summary"><div><span>Virtual cash</span><strong>{dollars(portfolio!.cashCents)}</strong></div><div><span>Portfolio value</span><strong>{dollars(valued!.equityCents)}</strong></div><div><span>Unrealised P/L · USD</span><strong className={(valued!.unrealizedCents ?? 0) < 0 ? "negative" : "positive"}>{dollars(valued!.unrealizedCents)}</strong>{valued!.unrealizedPercent !== null && <small>{percent(valued!.unrealizedPercent)} on open USD cost</small>}</div><div><span>Realised P/L · USD</span><strong className={portfolio!.realizedCents < 0 ? "negative" : "positive"}>{dollars(portfolio!.realizedCents)}</strong></div></div>
      <div className="paper-layout"><form ref={ticketRef} className="paper-ticket" onSubmit={handleSubmit}>
        <div className="paper-ticket-heading"><h3>{editingId ? `Edit ${ticket.ticker} ${side}` : `New paper trade · ${ticket.ticker}`}</h3><span>{held ? `${shares(held.quantity)} shares held` : "No position yet"}</span></div>
        {editingId && <p className="paper-edit-note">Correcting a saved trade. Saving replaces this entry and recalculates the portfolio.</p>}<div className="paper-side"><button type="button" disabled={!!editingId} className={side === "buy" ? "active buy" : ""} aria-pressed={side === "buy"} onClick={() => setSide("buy")}>Buy</button><button type="button" disabled={!!editingId} className={side === "sell" ? "active sell" : ""} aria-pressed={side === "sell"} onClick={() => setSide("sell")}>Sell</button></div>
        <label>Entry price<select disabled={!!editingId} value={entry} onChange={event => { setEntry(event.target.value as "quote" | "manual"); if (!executedAt) setExecutedAt(dateInput()); }}><option value="quote">Use latest available quote</option><option value="manual">Enter my actual trade price</option></select></label>
        {entry === "manual" ? <div className="paper-input-pair"><label>Fill price per share · USD<input aria-label="Trade price per share" type="number" min="0.000001" step="any" value={manualPrice} onChange={event => setManualPrice(event.target.value)} placeholder="e.g. 150.25" required/></label><label>Trade date & time · device time<input aria-label="Trade date and time" type="datetime-local" value={executedAt} onChange={event => setExecutedAt(event.target.value)} required/></label></div> : <p className="paper-quote">{quote ? <><strong>${money(quote.c)}</strong><span>{quote.source ?? "Available quote"} · {new Date(quote.t * 1000).toLocaleString("en-IE", { timeZone: "Europe/Dublin", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} Dublin</span></> : "Loading quote. You can also enter your actual trade price."}</p>}
        <div className="paper-input-pair"><label><span>Trade size <select aria-label="Trade size unit" value={sizeMode} disabled={!!editingId} onChange={event => { setSizeMode(event.target.value as "cash" | "shares"); setSize(event.target.value === "cash" ? "100" : "1"); }}><option value="cash">USD</option><option value="shares">Shares</option></select></span><input aria-label={sizeMode === "cash" ? "Trade amount in USD" : "Number of shares"} type="number" min={sizeMode === "cash" ? "0.01" : "0.00000001"} step={sizeMode === "cash" ? "0.01" : "0.00000001"} value={size} onChange={event => setSize(event.target.value)} required/></label><label><span>Fees<select aria-label="Fee currency" value={feeCurrency} onChange={event => setFeeCurrency(event.target.value as "USD" | "EUR")}><option value="USD">USD</option><option value="EUR">EUR</option></select></span><input aria-label={`Trade fees in ${feeCurrency}`} type="number" min="0" step="0.01" value={fee} onChange={event => setFee(event.target.value)} required/></label></div>
        <label className="paper-purchase-fx">Trade FX rate · USD for €1 <span className="muted">Optional unless fees are in EUR</span><input aria-label="Trade exchange rate USD per EUR" type="number" min="0.000001" step="any" value={purchaseFx} onChange={event => setPurchaseFx(event.target.value)} placeholder="e.g. 1.10" required={feeCurrency === "EUR"}/></label>
        <p className="paper-fine">Use the USD fill price from your confirmation. Adding its exchange rate lets MarketMap compare your return in euros.</p>
        <div className="paper-preview"><span>{shares(quantity)} shares · {side === "buy" ? "Cash required" : "Cash returned"}, including fees</span><strong>{Number.isFinite(total) && total >= 0 ? dollars(total) : "—"}</strong></div>
        {euroCost !== null && <p className="paper-fine">{side === "buy" ? "Original cost" : "Sale proceeds"} in EUR, {side === "buy" ? "including" : "after"} fees: <strong>{euros(euroCost)}</strong></p>}
        <button className={`primary-button paper-submit ${side}`} disabled={!ready || (entry === "quote" && !quote)} type="submit">{editingId ? "Save trade correction" : `Record new paper ${side}`}</button>{editingId && <button type="button" className="text-button paper-cancel-edit" onClick={clearEdit}>Cancel correction</button>}<p className="paper-fine">Only virtual cash changes. Quote-based entries use the displayed price, which may be delayed. Manual entries let you mirror your broker’s fills. To change an existing purchase, use Edit in the trade journal. No real orders are submitted.</p>
      </form><div className="paper-holdings"><h3>Open positions <span className="count">{portfolio!.positions.length}</span></h3>{portfolio!.positions.length ? <div className="paper-table-wrap"><table className="paper-table"><thead><tr><th>Company</th><th>Shares / avg. cost</th><th>Value / P/L</th></tr></thead><tbody>{portfolio!.positions.map(position => { const mark = available[position.ticker]; const valuation = valuePaperPosition(position, mark?.c ?? 0, currentFx); const marketValue = valuation.valueCents; const pnl = valuation.pnlCents; return <tr key={position.ticker}><td><button className="text-button" onClick={() => onSelect(position.ticker, position.name)}>{position.ticker} <Icon name="arrow" size={12}/></button><small>{position.name}</small></td><td>{shares(position.quantity)}<small>${money(position.costCents / 100 / position.quantity)} avg. USD cost incl. fees</small>{position.euroCostCents !== null && <small>{euros(position.euroCostCents)} original EUR cost</small>}{account.trades.some(trade => trade.ticker === position.ticker && trade.side === "buy") && <button className="text-button paper-edit-link" onClick={() => startEdit([...account.trades].filter(trade => trade.ticker === position.ticker && trade.side === "buy").sort((a, b) => b.time - a.time)[0])}>Edit last buy</button>}</td><td>{dollars(marketValue)}<small className={(pnl ?? 0) < 0 ? "negative" : "positive"}>{pnl === null ? "Awaiting quote" : `${dollars(pnl)} · ${valuation.returnPercent === null ? "—" : percent(valuation.returnPercent)} USD`}</small>{position.euroCostCents !== null && valuation.euroValueCents !== null && <small>{euros(valuation.euroValueCents)} current EUR value</small>}{valuation.euroPnlCents !== null && <small className={valuation.euroPnlCents < 0 ? "negative" : "positive"}>{account.eurUsdOverride ? "" : "≈ "}{euros(valuation.euroPnlCents)} · {valuation.euroReturnPercent === null ? "—" : percent(valuation.euroReturnPercent)} EUR incl. FX</small>}{position.euroCostCents !== null && valuation.euroPnlCents === null && <small>EUR return awaiting comparison FX rate.</small>}{position.euroCostCents === null && <small>Add the purchase FX rate to compare EUR returns.</small>}{mark && <small>{new Date(mark.t * 1000).toLocaleString("en-IE", { timeZone: "Europe/Dublin", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} Dublin · {mark.source ?? "Available quote"}</small>}</td></tr>; })}</tbody></table></div> : <div className="paper-empty"><Icon name="chart" size={28}/><p>Your first paper trade starts here.</p><span>Choose a company from search, then record a buy.</span></div>}
        <form className="paper-funding" onSubmit={addCash}><label>Add virtual cash · USD<input aria-label="Virtual cash to add" type="number" min="0.01" step="0.01" value={funds} onChange={event => setFunds(event.target.value)} required/></label><button type="submit" className="text-button"><Icon name="plus" size={14}/>Add cash</button></form><p className="paper-fine">Values use the latest available provider prices. {pricesFailed ? "A price refresh failed; earlier quotes remain visible. " : ""}{valued!.missing.length ? `Awaiting prices for ${valued!.missing.join(", ")}. ` : ""}Cost basis includes entered fees. Stored only in this browser; clearing site data removes the portfolio.</p>
      </div></div>
      <details className="paper-fx-details"><summary>EUR returns & comparison exchange rate</summary><p className="paper-fine">USD returns measure the stock gain against your saved USD cost. EUR returns use each purchase’s original exchange rate and the comparison rate below. Fees are included. Editing the new-trade form alone does not change a saved holding.</p><p className="paper-fine">{account.eurUsdOverride ? `Using your entered rate: €1 = $${account.eurUsdOverride.rate}, saved ${new Date(account.eurUsdOverride.asOf * 1000).toLocaleString("en-IE", { timeZone: "Europe/Dublin" })} Dublin.` : euroRate ? `€1 = $${euroRate.rate} · ${euroRate.source}, ${euroRate.date}. This is a reference rate, not Trading 212’s live FX rate.` : fxError || "Loading the free EUR reference rate…"} Delayed stock prices and different FX rates can cause a difference from your broker.</p><form className="paper-funding" onSubmit={handleComparisonFx}><label>Current comparison rate · USD for €1<input aria-label="Current EUR comparison exchange rate" type="number" min="0.000001" step="any" value={comparisonFx ?? String(currentFx ?? "")} onChange={event => setComparisonFx(event.target.value)} required/></label><button className="text-button" type="submit">Use this rate</button>{account.eurUsdOverride && <button className="text-button" type="button" onClick={() => { update(previous => { if (!previous) throw new Error("Portfolio unavailable"); const next = { ...previous }; delete next.eurUsdOverride; return next; }); setComparisonFx(null); }}>Use reference rate</button>}</form></details>
      <div className="paper-history-heading"><h3>Trade journal <span className="count">{recent.length}</span></h3><button className="text-button" onClick={() => setConfirmReset(true)}>Reset portfolio</button></div>
      {recent.length ? <div className="paper-table-wrap"><table className="paper-table paper-journal"><thead><tr><th>Trade time · Dublin</th><th>Trade</th><th>Shares</th><th>Entry price / fees</th><th>Cash movement</th><th>Price source</th><th>Correct entry</th></tr></thead><tbody>{recent.slice(0, historyLimit).map(trade => <tr key={trade.id}><td>{new Date(trade.time * 1000).toLocaleString("en-IE", { timeZone: "Europe/Dublin", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</td><td><span className={trade.side === "buy" ? "positive" : "negative"}>{trade.side.toUpperCase()}</span> {trade.ticker}</td><td>{shares(trade.quantity)}</td><td>${money(trade.price)}<small>{trade.feeCurrency === "EUR" ? euros(trade.originalFeeCents ?? 0) : dollars(trade.feeCents)} fees</small>{trade.fxRate && <small>€1 = ${trade.fxRate}</small>}</td><td>{trade.side === "buy" ? "−" : "+"}{dollars(tradeValueCents(trade) + (trade.side === "buy" ? trade.feeCents : -trade.feeCents))}</td><td>{trade.source}{trade.quoteTime && <small>Quote: {new Date(trade.quoteTime * 1000).toLocaleString("en-IE", { timeZone: "Europe/Dublin", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} Dublin</small>}</td><td><button className="text-button" onClick={() => startEdit(trade)} aria-label={`Edit ${trade.ticker} ${trade.side} trade`}>Edit</button></td></tr>)}</tbody></table>{recent.length > historyLimit && <button className="text-button" onClick={() => setHistoryLimit(limit => limit + 20)}>Show more trades</button>}</div> : <p className="paper-fine">Your buys and sells will appear here, and on the matching stock chart.</p>}
    </>}
    {confirmReset && <div className="paper-reset" role="group" aria-label="Confirm paper portfolio reset"><p>Reset virtual cash to $10,000 and remove this paper trade journal? Download a backup first if you want to keep it.</p><button className="text-button" onClick={() => { update(() => newPaperAccount()); setConfirmReset(false); setError(""); setNotice("Paper portfolio reset to $10,000."); }}>Reset paper portfolio</button><button className="text-button" onClick={() => setConfirmReset(false)}>Keep my portfolio</button></div>}
    {error && <p className="paper-message negative" role="alert">{error}</p>}{notice && <p className="paper-message positive" role="status">{notice}</p>}
  </section>;
}
