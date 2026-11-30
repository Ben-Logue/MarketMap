import assert from "node:assert/strict";
import test from "node:test";
import { calculateTradeGuide, parseDailyCsv, parseFinnhubCandles } from "./trade-guide.ts";

const DAY = 86400;
const now = Date.parse("2026-11-26T12:00:00Z") / 1000;
const today = Math.floor(now / DAY) * DAY;

// Synthetic history for calculation tests only; never imported by the application.
function pullbackHistory(spread = .65) {
  return Array.from({ length: 100 }, (_, i) => {
    const close = i < 60 ? 90 + i * .15 : i <= 75 ? 100 + (20 / 15) * (i - 60) : i <= 85 ? 120 - 1.3 * (i - 75) : 107 + .25 * (i - 85);
    return { time: today - (100 - i) * DAY, open: close, high: close + spread, low: close - spread, close };
  });
}

test("qualifying pullback has correctly ordered, rounded targets and conservative reward/risk", () => {
  const guide = calculateTradeGuide(pullbackHistory(), now);
  assert.equal(guide.status, "setup");
  const { buyLow, buyHigh, sellLow, sellHigh, stop, rewardRisk, nearEntry } = guide.plan;
  assert.ok(0 < stop && stop < buyLow && buyLow < buyHigh && buyHigh < sellLow && sellLow < sellHigh);
  assert.ok(rewardRisk >= 2);
  assert.equal(rewardRisk, (sellLow - buyHigh) / (buyHigh - stop));
  assert.equal(guide.indicators.support, 106.35);
  assert.equal(guide.indicators.resistance, 120.65);
  assert.equal(nearEntry, false);
  for (const price of [buyLow, buyHigh, sellLow, sellHigh, stop]) assert.ok(Math.abs(price * 100 - Math.round(price * 100)) < 1e-8);
});

test("higher volatility suppresses a setup whose reward/risk falls below 2:1", () => {
  const guide = calculateTradeGuide(pullbackHistory(3), now);
  assert.equal(guide.status, "no-setup");
  assert.equal(guide.plan, null);
  assert.ok(guide.reasons.some(reason => reason.includes("2:1")));
  assert.ok(guide.referenceLevels.buy);
  assert.ok(guide.referenceLevels.sell);
  assert.ok(guide.referenceLevels.stop > 0);
  assert.ok(guide.referenceLevels.rewardRisk > 0 && guide.referenceLevels.rewardRisk < 2);
});

test("failed trend rules retain reference zones without approving a trade", () => {
  const history = pullbackHistory().map((candle, i) => i >= 50 && i <= 64 ? { ...candle, open: candle.open + 20, high: candle.high + 20, low: candle.low + 20, close: candle.close + 20 } : candle);
  const guide = calculateTradeGuide(history, now);
  assert.equal(guide.status, "no-setup");
  assert.equal(guide.plan, null);
  assert.ok(guide.reasons.some(reason => reason.includes("upward-trend")));
  assert.ok(guide.referenceLevels.buy && guide.referenceLevels.sell);
  assert.ok(guide.referenceLevels.rewardRisk >= 2);
});

test("a missing sell zone does not erase an available buy reference", () => {
  const history = pullbackHistory().map((candle, i) => ({ ...candle, high: 130 + i * .1 }));
  const guide = calculateTradeGuide(history, now);
  assert.equal(guide.status, "no-setup");
  assert.equal(guide.plan, null);
  assert.ok(guide.referenceLevels.buy);
  assert.equal(guide.referenceLevels.sell, null);
  assert.equal(guide.referenceLevels.rewardRisk, null);
});

test("Wilder ATR includes overnight gaps; RSI handles unchanged prices and zero losses", () => {
  const constant = Array.from({ length: 60 }, (_, i) => ({ time: today - (60 - i) * DAY, open: 100, high: 101, low: 99, close: 100 }));
  const unchanged = calculateTradeGuide(constant, now);
  assert.equal(unchanged.indicators.atr, 2);
  assert.equal(unchanged.indicators.rsi, 50);
  const gap = [...constant.slice(0, -1), { ...constant.at(-1), open: 110, close: 110, high: 111, low: 109 }];
  const gapped = calculateTradeGuide(gap, now);
  assert.ok(Math.abs(gapped.indicators.atr - (2 * 13 + 11) / 14) < 1e-10);
  assert.equal(gapped.indicators.rsi, 100);
  assert.equal(gapped.plan, null);
});

test("falling trend or overheated RSI cannot produce buy/sell targets", () => {
  for (const direction of [-1, 1]) {
    const history = Array.from({ length: 90 }, (_, i) => {
      const close = 150 + direction * i;
      return { time: today - (90 - i) * DAY, open: close, high: close + 1, low: close - 1, close };
    });
    const guide = calculateTradeGuide(history, now);
    assert.equal(guide.status, "no-setup");
    assert.equal(guide.plan, null);
    assert.ok(guide.reasons.some(reason => reason.includes("RSI")));
  }
});

test("missing, stale, duplicate, future, discontinuous, and malformed history never produce targets", () => {
  const source = pullbackHistory();
  const invalidCases = [
    [], source.slice(-59),
    source.map(candle => ({ ...candle, time: candle.time - 10 * DAY })),
    [...source, source.at(-1)],
    [...source, { ...source.at(-1), time: today + DAY }],
    source.map((candle, i) => i === 98 ? { ...candle, high: 0 } : candle),
    source.map((candle, i) => i === 98 ? { ...candle, close: NaN } : candle),
    source.map((candle, i) => i === 98 ? { ...candle, time: Infinity } : candle),
    source.map((candle, i) => i === 98 ? { ...candle, open: 250, high: 251, low: 249, close: 250 } : candle),
    source.filter((_, i) => i < 82 || i > 92),
  ];
  for (const history of invalidCases) {
    const guide = calculateTradeGuide(history, now);
    assert.equal(guide.status, "insufficient-data");
    assert.equal(guide.plan, null);
    assert.equal(guide.referenceLevels, null);
    assert.ok(guide.reasons.length);
  }
});

test("today's incomplete bar is excluded and chronological order is normalized", () => {
  const source = pullbackHistory();
  const expected = calculateTradeGuide(source, now);
  const withToday = [...source, { ...source.at(-1), time: today }].reverse();
  assert.deepEqual(calculateTradeGuide(withToday, now), expected);
});

test("CSV supports quoted headers, extra columns, CRLF, and explicit symbol matching", () => {
  const csv = '\uFEFF"Date","Open","High","Low","Close","Volume","Symbol"\r\n2026-11-25,100,102,99,101,1000,AAPL\r\n';
  assert.deepEqual(parseDailyCsv(csv, "AAPL"), [{ time: Date.parse("2026-11-25T00:00:00Z") / 1000, open: 100, high: 102, low: 99, close: 101 }]);
  assert.throws(() => parseDailyCsv(csv, "MSFT"), /symbol must be MSFT/);
  assert.equal(parseDailyCsv("Date;Open;High;Low;Close\n2026-11-25;100;102;99;101", "AAPL").length, 1);
});

test("CSV rejects missing OHLC, impossible dates, empty values, and inconsistent prices", () => {
  for (const csv of [
    "Date,Close\n2026-11-25,100",
    "Date,Open,High,Low,Close\n2026-02-30,100,102,99,101",
    "Date,Open,High,Low,Close\n2026-11-25,100,,99,101",
    "Date,Open,High,Low,Close\n2026-11-25,100,99,99,101",
    'Date,Open,High,Low,Close\n"2026-11-25,100,102,99,101',
  ]) assert.throws(() => parseDailyCsv(csv, "AAPL"));
});

test("Finnhub payload requires complete matching OHLC arrays", () => {
  assert.deepEqual(parseFinnhubCandles({ s: "no_data" }), []);
  assert.throws(() => parseFinnhubCandles({ s: "ok", t: [1], o: [], h: [2], l: [1], c: [1] }));
  assert.throws(() => parseFinnhubCandles({ error: "Access denied" }));
  assert.deepEqual(parseFinnhubCandles({ s: "ok", t: [1], o: [100], h: [102], l: [99], c: [101] }), [{ time: 1, open: 100, high: 102, low: 99, close: 101 }]);
});
