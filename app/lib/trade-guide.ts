export type DailyCandle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
};

export type TradeGuide = {
  status: "setup" | "no-setup" | "insufficient-data";
  reasons: string[];
  asOf: number | null;
  sessions: number;
  close: number | null;
  indicators: { atr: number; rsi: number; sma20: number; sma50: number; support: number | null; resistance: number | null } | null;
  referenceLevels: {
    buy: { low: number; high: number } | null;
    sell: { low: number; high: number } | null;
    stop: number | null;
    rewardRisk: number | null;
  } | null;
  plan: { buyLow: number; buyHigh: number; sellLow: number; sellHigh: number; stop: number; rewardRisk: number; nearEntry: boolean } | null;
};

const DAY = 86400;
const roundPrice = (value: number) => Math.round(value * 100) / 100;
const positive = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

function empty(reason: string, candles: DailyCandle[] = []): TradeGuide {
  const latest = candles[candles.length - 1];
  return { status: "insufficient-data", reasons: [reason], asOf: latest?.time ?? null, sessions: candles.length, close: latest?.close ?? null, indicators: null, referenceLevels: null, plan: null };
}

/** End-of-day, long-only pullback rules. No preview prices or random chart data enter this function. */
export function calculateTradeGuide(input: DailyCandle[], now = Date.now() / 1000): TradeGuide {
  if (!Array.isArray(input) || input.length > 2000) return empty("Provide up to 2,000 daily price rows.");
  if (input.some(candle => !candle || ![candle.open, candle.high, candle.low, candle.close].every(positive) || !positive(candle.time) || candle.low > Math.min(candle.open, candle.close) || candle.high < Math.max(candle.open, candle.close) || candle.low > candle.high)) {
    return empty("Price history contains invalid OHLC values. Check the source data.");
  }
  const today = Math.floor(now / DAY) * DAY;
  if (input.some(candle => candle.time >= today + DAY)) return empty("Price history contains future dates.");
  const candles = input.filter(candle => candle.time < today).sort((a, b) => a.time - b.time);
  if (new Set(candles.map(candle => Math.floor(candle.time / DAY))).size !== candles.length) return empty("Use one price row per day. Duplicate dates were found.");
  if (candles.length < 60) return empty("At least 60 completed daily sessions are required. Today's row is excluded.", candles);
  const recent = candles.slice(-60);
  const latest = candles[candles.length - 1];
  if (now - latest.time > 7 * DAY) return empty("The latest daily price is over seven days old. Load fresh history before using price targets.", candles);
  if (recent.some((candle, i) => i > 0 && candle.time - recent[i - 1].time > 7 * DAY)) return empty("Recent daily history has gaps longer than seven days. Use a complete daily export.", candles);
  if (recent[recent.length - 1].time - recent[0].time > 110 * DAY) return empty("The rows do not appear to be daily sessions. Import daily, rather than weekly or monthly, prices.", candles);
  if (recent.some((candle, i) => i > 0 && Math.abs(candle.close / recent[i - 1].close - 1) > .35)) return empty("A large price discontinuity was found. Check for splits or other corporate actions and use consistently adjusted OHLC data.", candles);

  const average = (period: number) => candles.slice(-period).reduce((sum, candle) => sum + candle.close, 0) / period;
  const changes = candles.slice(1).map((candle, i) => candle.close - candles[i].close);
  const trueRanges = candles.slice(1).map((candle, i) => Math.max(candle.high - candle.low, Math.abs(candle.high - candles[i].close), Math.abs(candle.low - candles[i].close)));
  const wilder = (values: number[]) => {
    let result = values.slice(0, 14).reduce((sum, value) => sum + value, 0) / 14;
    for (const value of values.slice(14)) result = (result * 13 + value) / 14;
    return result;
  };
  const atr = wilder(trueRanges);
  if (!Number.isFinite(atr) || atr <= 0) return empty("Price history has no measurable volatility. No price guide can be calculated.", candles);
  const gain = wilder(changes.map(change => Math.max(0, change)));
  const loss = wilder(changes.map(change => Math.max(0, -change)));
  const rsi = loss === 0 ? gain === 0 ? 50 : 100 : 100 - 100 / (1 + gain / loss);
  const sma20 = average(20), sma50 = average(50);
  const supports: number[] = [], resistances: number[] = [];
  // Pivots need two completed sessions on either side; the most recent two bars cannot confirm a pivot.
  for (let i = 2; i < recent.length - 2; i++) {
    const neighbors = [recent[i - 2], recent[i - 1], recent[i + 1], recent[i + 2]];
    if (neighbors.every(candle => candle.low > recent[i].low)) supports.push(recent[i].low);
    if (neighbors.every(candle => candle.high < recent[i].high)) resistances.push(recent[i].high);
  }
  const support = supports.filter(value => value <= latest.close && latest.close - value <= 3 * atr).sort((a, b) => b - a)[0] ?? null;
  const resistance = resistances.filter(value => value > latest.close + .25 * atr).sort((a, b) => a - b)[0] ?? null;
  const indicators = { atr, rsi, sma20, sma50, support, resistance };
  const reasons: string[] = [];
  if (sma20 < sma50 || latest.close < sma50) reasons.push("The close and moving averages do not meet the upward-trend rule (close ≥ 50-day average and 20-day average ≥ 50-day average).");
  if (rsi > 70) reasons.push("RSI is above 70. The pullback rules wait for momentum to cool.");
  if (rsi < 35) reasons.push("RSI is below 35. The pullback rules wait for momentum to stabilise.");
  if (support === null) reasons.push("No confirmed support was found within three daily ATRs below the latest close.");
  if (resistance === null) reasons.push("No confirmed overhead resistance was found in the last 60 sessions to anchor a sell zone.");

  // Price levels are research data. Qualification is a separate decision, so a failed
  // trend or reward/risk filter must not erase otherwise valid support/resistance zones.
  const referenceLevels: NonNullable<TradeGuide["referenceLevels"]> = { buy: null, sell: null, stop: null, rewardRisk: null };
  if (support !== null) {
    const low = roundPrice(support - .1 * atr), high = roundPrice(support + .25 * atr);
    if (low > 0 && high > low) referenceLevels.buy = { low, high };
    const stop = roundPrice(support - 1.5 * atr);
    if (referenceLevels.buy && stop > 0 && stop < low) referenceLevels.stop = stop;
  }
  if (resistance !== null) {
    const low = roundPrice(resistance - .25 * atr), high = roundPrice(resistance);
    if (low > 0 && high > low) referenceLevels.sell = { low, high };
  }
  const { buy, sell, stop } = referenceLevels;
  if (buy && sell && stop !== null && sell.low > buy.high) {
    referenceLevels.rewardRisk = (sell.low - buy.high) / (buy.high - stop);
  }
  let candidate: TradeGuide["plan"] = null;
  if (support !== null && resistance !== null) {
    const rewardRisk = referenceLevels.rewardRisk;
    if (!buy || !sell || stop === null || rewardRisk === null || rewardRisk < 2) {
      reasons.push("The available price levels do not offer at least 2:1 potential reward to risk after rounding. No qualifying buy setup.");
    } else {
      candidate = { buyLow: buy.low, buyHigh: buy.high, sellLow: sell.low, sellHigh: sell.high, stop, rewardRisk, nearEntry: latest.close >= buy.low && latest.close <= buy.high };
    }
  }
  return { status: reasons.length ? "no-setup" : "setup", reasons: reasons.length ? reasons : ["The upward-trend, momentum, confirmed-price-level, and minimum 2:1 reward/risk rules are met."], asOf: latest.time, sessions: candles.length, close: latest.close, indicators, referenceLevels, plan: reasons.length ? null : candidate };
}

function csvFields(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let value = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') {
      if (quoted && line[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (line[i] === delimiter && !quoted) { fields.push(value.trim()); value = ""; }
    else value += line[i];
  }
  if (quoted) throw new Error("CSV contains an unmatched quote.");
  fields.push(value.trim());
  return fields;
}

/** CSV stays in the browser. A symbol column, when present, must match the selected stock. */
export function parseDailyCsv(text: string, ticker: string): DailyCandle[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(line => line.trim());
  if (lines.length < 2 || lines.length > 2001) throw new Error("Import a CSV with a header and up to 2,000 daily rows.");
  const delimiter = lines[0].includes(";") ? ";" : ",";
  const headers = csvFields(lines[0], delimiter).map(field => field.toLowerCase());
  const indices = ["date", "open", "high", "low", "close"].map(name => headers.indexOf(name));
  if (indices.some(index => index < 0)) throw new Error("CSV needs Date, Open, High, Low, and Close columns. Dates must use YYYY-MM-DD.");
  const symbolIndex = Math.max(headers.indexOf("symbol"), headers.indexOf("ticker"));
  return lines.slice(1).map((line, i) => {
    const fields = csvFields(line, delimiter);
    if (symbolIndex >= 0 && fields[symbolIndex]?.toUpperCase() !== ticker.toUpperCase()) throw new Error(`Row ${i + 2}: symbol must be ${ticker}.`);
    const date = fields[indices[0]];
    const milliseconds = /^\d{4}-\d{2}-\d{2}$/.test(date ?? "") ? Date.parse(`${date}T00:00:00Z`) : NaN;
    if (!Number.isFinite(milliseconds) || new Date(milliseconds).toISOString().slice(0, 10) !== date) throw new Error(`Row ${i + 2}: date must be a valid YYYY-MM-DD date.`);
    const [open, high, low, close] = indices.slice(1).map(index => fields[index]?.trim() ? Number(fields[index]) : NaN);
    if (![open, high, low, close].every(positive) || low > Math.min(open, close) || high < Math.max(open, close) || low > high) throw new Error(`Row ${i + 2}: check the Open, High, Low, and Close values.`);
    return { time: milliseconds / 1000, open, high, low, close };
  });
}

export function parseFinnhubCandles(data: unknown): DailyCandle[] {
  if (!data || typeof data !== "object") throw new Error("Invalid historical price response.");
  const payload = data as Record<string, unknown>;
  if (payload.s === "no_data") return [];
  if (payload.s !== "ok" || ![payload.t, payload.o, payload.h, payload.l, payload.c].every(Array.isArray)) throw new Error("Invalid historical price response.");
  const { t, o, h, l, c } = payload as { t: number[]; o: number[]; h: number[]; l: number[]; c: number[] };
  if (!t.length || t.length > 2000 || [o, h, l, c].some(values => values.length !== t.length)) throw new Error("Incomplete historical price response.");
  return t.map((time, i) => ({ time, open: o[i], high: h[i], low: l[i], close: c[i] }));
}
