export const PAPER_STORAGE_KEY = "market-map-paper-portfolio-v1";
export type PaperTrade = {
  id: string; ticker: string; name: string; side: "buy" | "sell";
  quantity: number; price: number; feeCents: number; time: number;
  source: string; quoteTime?: number;
  fxRate?: number; feeCurrency?: "USD" | "EUR"; originalFeeCents?: number;
};
export type PaperAccount = { version: 1; fundingCents: number; trades: PaperTrade[]; eurUsdOverride?: { rate: number; asOf: number } };
export type PaperPosition = { ticker: string; name: string; quantity: number; costCents: number; euroCostCents: number | null };
const units = (quantity: number) => Math.round(quantity * 1e8);
const amount = (value: number) => Number.isSafeInteger(value) && value >= 0 && value <= 1e12;
const validFx = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 1000;
export function newPaperAccount(): PaperAccount { return { version: 1, fundingCents: 1_000_000, trades: [] }; }
export function tradeValueCents(trade: Pick<PaperTrade, "quantity" | "price">) { return Math.round(trade.quantity * trade.price * 100); }
export function paperEuroCostCents(trade: Pick<PaperTrade, "quantity" | "price" | "feeCents" | "fxRate" | "feeCurrency" | "originalFeeCents">): number | null {
  if (!validFx(trade.fxRate)) return null;
  const fee = trade.feeCurrency === "EUR" ? trade.originalFeeCents ?? 0 : Math.round(trade.feeCents / trade.fxRate);
  return Math.round(trade.quantity * trade.price / trade.fxRate * 100) + fee;
}

/** Rebuild in execution order so backdated real-world entries obey cash and position limits. */
export function paperPortfolio(account: PaperAccount, now = Date.now() / 1000) {
  if (account?.version !== 1 || !amount(account.fundingCents) || !Array.isArray(account.trades) || account.trades.length > 5000) throw new Error("The saved paper portfolio is invalid.");
  if (account.eurUsdOverride && (!validFx(account.eurUsdOverride.rate) || !Number.isFinite(account.eurUsdOverride.asOf) || account.eurUsdOverride.asOf <= 0 || account.eurUsdOverride.asOf > now + 60)) throw new Error("The EUR comparison exchange rate is invalid.");
  const positions = new Map<string, { ticker: string; name: string; units: number; costCents: number; euroCostCents: number | null }>();
  const ids = new Set<string>();
  let cashCents = account.fundingCents, realizedCents = 0;
  const ordered = account.trades.map((trade, order) => ({ trade, order })).sort((a, b) => a.trade.time - b.trade.time || a.order - b.order);
  for (const { trade } of ordered) {
    if (!trade || typeof trade.id !== "string" || !trade.id || ids.has(trade.id) || !/^[A-Z0-9.:-]{1,15}$/.test(trade.ticker) || typeof trade.name !== "string" || trade.name.length > 150 || !["buy", "sell"].includes(trade.side) || !Number.isFinite(trade.quantity) || trade.quantity <= 0 || !Number.isSafeInteger(units(trade.quantity)) || Math.abs(units(trade.quantity) - trade.quantity * 1e8) > .0001 || !Number.isFinite(trade.price) || trade.price <= 0 || trade.price > 1e9 || !amount(trade.feeCents) || !Number.isFinite(trade.time) || trade.time <= 0 || trade.time > now + 60 || typeof trade.source !== "string" || trade.source.length > 200 || (trade.quoteTime !== undefined && (!Number.isFinite(trade.quoteTime) || trade.quoteTime <= 0 || trade.quoteTime > trade.time + 5)) || (trade.fxRate !== undefined && !validFx(trade.fxRate)) || (trade.feeCurrency !== undefined && !["USD", "EUR"].includes(trade.feeCurrency)) || (trade.originalFeeCents !== undefined && !amount(trade.originalFeeCents))) throw new Error("A paper trade contains invalid values. Use positive prices and up to eight decimal places for shares.");
    if (trade.feeCurrency === "EUR" && (!validFx(trade.fxRate) || trade.originalFeeCents === undefined || Math.round(trade.originalFeeCents * trade.fxRate) !== trade.feeCents)) throw new Error("Enter the purchase FX rate to convert the EUR fee into USD.");
    ids.add(trade.id);
    const value = tradeValueCents(trade);
    if (!amount(value) || value < 1 || units(trade.quantity) < 1) throw new Error("A paper trade must be worth at least $0.01.");
    const position = positions.get(trade.ticker) ?? { ticker: trade.ticker, name: trade.name, units: 0, costCents: 0, euroCostCents: 0 };
    if (trade.side === "buy") {
      if (value + trade.feeCents > cashCents) throw new Error(`Not enough virtual cash for the ${trade.ticker} buy on ${new Date(trade.time * 1000).toLocaleDateString("en-IE", { timeZone: "Europe/Dublin" })}. Add virtual cash or reduce the trade.`);
      cashCents -= value + trade.feeCents;
      const euroCost = paperEuroCostCents(trade);
      if (!position.units) position.euroCostCents = 0;
      position.euroCostCents = position.euroCostCents === null || euroCost === null ? null : position.euroCostCents + euroCost;
      position.units += units(trade.quantity);
      position.costCents += value + trade.feeCents;
    } else {
      if (units(trade.quantity) > position.units) throw new Error(`You cannot sell more ${trade.ticker} shares than you hold at that time.`);
      if (trade.feeCents > value) throw new Error("The sell fee cannot exceed the sale value.");
      const cost = units(trade.quantity) === position.units ? position.costCents : Math.round(position.costCents * units(trade.quantity) / position.units);
      if (position.euroCostCents !== null) position.euroCostCents -= units(trade.quantity) === position.units ? position.euroCostCents : Math.round(position.euroCostCents * units(trade.quantity) / position.units);
      cashCents += value - trade.feeCents;
      realizedCents += value - trade.feeCents - cost;
      position.units -= units(trade.quantity);
      position.costCents -= cost;
    }
    if (!amount(cashCents) || !amount(position.costCents) || (position.euroCostCents !== null && !amount(position.euroCostCents)) || !Number.isSafeInteger(position.units)) throw new Error("This trade exceeds the paper portfolio's supported size.");
    positions.set(trade.ticker, position);
  }
  return { cashCents, realizedCents, positions: [...positions.values()].filter(position => position.units > 0).map(position => ({ ticker: position.ticker, name: position.name, quantity: position.units / 1e8, costCents: position.costCents, euroCostCents: position.euroCostCents })) as PaperPosition[] };
}

export function addPaperTrade(account: PaperAccount, trade: PaperTrade): PaperAccount {
  const next = { ...account, trades: [...account.trades, trade] };
  paperPortfolio(next);
  return next;
}
export function editPaperTrade(account: PaperAccount, trade: PaperTrade): PaperAccount {
  const existing = account.trades.find(item => item.id === trade.id);
  if (!existing) throw new Error("This saved trade no longer exists. Reopen the trade journal.");
  if (existing.ticker !== trade.ticker || existing.side !== trade.side) throw new Error("Keep the original company and buy/sell direction when correcting a trade.");
  const next = { ...account, trades: account.trades.map(item => item.id === trade.id ? trade : item) };
  paperPortfolio(next);
  return next;
}
export function fundPaperAccount(account: PaperAccount, dollars: number): PaperAccount {
  const cents = Math.round(dollars * 100);
  if (!Number.isFinite(dollars) || cents <= 0 || !amount(cents)) throw new Error("Enter a positive virtual cash amount.");
  const next = { ...account, fundingCents: account.fundingCents + cents };
  paperPortfolio(next);
  return next;
}
export function readPaperAccount(raw: string | null): PaperAccount {
  if (!raw) return newPaperAccount();
  try {
    const account = JSON.parse(raw) as PaperAccount;
    paperPortfolio(account);
    return account;
  } catch { throw new Error("Your saved paper portfolio could not be read. Download a backup before starting a new portfolio."); }
}

/** Missing prices leave valuation unknown rather than silently using zero or sample prices. */
export function valuePaperPosition(position: PaperPosition, price: number, eurUsdRate?: number) {
  const valueCents = Number.isFinite(price) && price > 0 ? Math.round(position.quantity * price * 100) : null;
  const pnlCents = valueCents === null ? null : valueCents - position.costCents;
  const euroValueCents = valueCents === null || !validFx(eurUsdRate) ? null : Math.round(position.quantity * price / eurUsdRate * 100);
  const euroPnlCents = euroValueCents === null || position.euroCostCents === null ? null : euroValueCents - position.euroCostCents;
  return { valueCents, pnlCents, returnPercent: pnlCents === null || position.costCents <= 0 ? null : pnlCents / position.costCents * 100, euroValueCents, euroPnlCents, euroReturnPercent: euroPnlCents === null || !position.euroCostCents ? null : euroPnlCents / position.euroCostCents * 100 };
}
export function valuePaperPortfolio(account: PaperAccount, prices: Record<string, number>) {
  const portfolio = paperPortfolio(account);
  let holdingsCents = 0, costCents = 0;
  const missing: string[] = [];
  for (const position of portfolio.positions) {
    const price = prices[position.ticker];
    if (!Number.isFinite(price) || price <= 0) { missing.push(position.ticker); continue; }
    holdingsCents += Math.round(position.quantity * price * 100);
    costCents += position.costCents;
  }
  return { ...portfolio, missing, equityCents: missing.length ? null : portfolio.cashCents + holdingsCents, unrealizedCents: missing.length ? null : holdingsCents - costCents, unrealizedPercent: missing.length || !costCents ? null : (holdingsCents - costCents) / costCents * 100 };
}
