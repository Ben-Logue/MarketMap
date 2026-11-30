import assert from "node:assert/strict";
import test from "node:test";
import { parseStockDirectory, searchStockDirectory } from "./stock-directory.ts";

const rows = [
  { symbol: "GOOGL", description: "ALPHABET INC-CL A", type: "Common Stock", currency: "USD", mic: "XNAS" },
  { symbol: "GOOG", description: "ALPHABET INC-CL C", type: "Common Stock", currency: "USD", mic: "XNAS" },
  { symbol: "NFLX", description: "NETFLIX INC", type: "Common Stock", currency: "USD", mic: "XNAS" },
  { symbol: "BABA", description: "ALIBABA GROUP", type: "ADR", currency: "USD", mic: "XNYS" },
];

test("provider directory includes companies beyond the hard-coded starter list", () => {
  const stocks = parseStockDirectory(rows);
  assert.equal(stocks.length, 4);
  assert.equal(searchStockDirectory(stocks, "netflix").stocks[0].ticker, "NFLX");
  assert.equal(searchStockDirectory(stocks, "alphabet").total, 2);
  assert.equal(searchStockDirectory(stocks, "Google").total, 2);
  assert.equal(searchStockDirectory(stocks, "GOOGL").stocks[0].ticker, "GOOGL");
});

test("directory parsing rejects malformed, non-dollar, and non-stock entries and deduplicates tickers", () => {
  const stocks = parseStockDirectory([...rows, rows[0], null,
    { symbol: "invalid ticker", description: "Bad", type: "Common Stock" },
    { symbol: "EUR", description: "Euro listing", type: "Common Stock", currency: "EUR" },
    { symbol: "SPY", description: "ETF", type: "ETP", currency: "USD" },
  ]);
  assert.equal(stocks.length, 4);
  assert.equal(parseStockDirectory([{ symbol: "O", description: "Realty Income", type: "REIT", currency: "USD" }]).length, 1);
  assert.throws(() => parseStockDirectory({ error: "denied" }));
});

test("the full directory is paginated without losing or repeating companies", () => {
  const stocks = parseStockDirectory(Array.from({ length: 61 }, (_, i) => ({ symbol: `T${String(i).padStart(3, "0")}`, description: `Company ${i}`, type: "Common Stock", currency: "USD" })));
  const first = searchStockDirectory(stocks, "", 0, 25);
  const second = searchStockDirectory(stocks, "", first.nextOffset, 25);
  const third = searchStockDirectory(stocks, "", second.nextOffset, 25);
  assert.equal(first.total, 61);
  assert.equal(first.universeTotal, 61);
  assert.equal(first.nextOffset, 25);
  assert.equal(third.nextOffset, null);
  assert.equal(new Set([...first.stocks, ...second.stocks, ...third.stocks].map(stock => stock.ticker)).size, 61);
});

test("exact ticker matches rank before broader name matches", () => {
  const stocks = parseStockDirectory([...rows, { symbol: "GO", description: "Grocery Outlet", type: "Common Stock" }, { symbol: "AAA", description: "GO Industries", type: "Common Stock" }]);
  const results = searchStockDirectory(stocks, "go");
  assert.equal(results.stocks[0].ticker, "GO");
  assert.equal(searchStockDirectory(stocks, "  nFlX  ").stocks[0].ticker, "NFLX");
  assert.equal(searchStockDirectory(stocks, "not a company").total, 0);
});
