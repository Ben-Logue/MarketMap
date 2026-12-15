import assert from "node:assert/strict";
import test from "node:test";
import { addPaperTrade, editPaperTrade, fundPaperAccount, newPaperAccount, paperPortfolio, readPaperAccount, valuePaperPortfolio, valuePaperPosition } from "./paper-trading.ts";

const time = Date.parse("2026-11-27T17:00:00Z") / 1000;
const trade = (fields = {}) => ({ id: "buy-1", ticker: "NVDA", name: "NVIDIA", side: "buy", quantity: 10, price: 100, feeCents: 0, time, source: "Entered trade price", ...fields });

test("buys, partial sells, fees and valuation reconcile to virtual cash and profit", () => {
  let account = addPaperTrade(newPaperAccount(), trade({ feeCents: 100 }));
  account = addPaperTrade(account, trade({ id: "sell-1", side: "sell", quantity: 4, price: 120, feeCents: 100, time: time + 60 }));
  const result = valuePaperPortfolio(account, { NVDA: 125 });
  assert.equal(result.cashCents, 947800);
  assert.equal(result.realizedCents, 7860);
  assert.equal(result.positions[0].quantity, 6);
  assert.equal(result.positions[0].costCents, 60060);
  assert.equal(result.unrealizedCents, 14940);
  assert.equal(result.equityCents - account.fundingCents, result.realizedCents + result.unrealizedCents);
});

test("average cost across multiple buys and a full close leaves no residual shares or cost", () => {
  let account = addPaperTrade(newPaperAccount(), trade());
  account = addPaperTrade(account, trade({ id: "buy-2", price: 200, time: time + 60 }));
  account = addPaperTrade(account, trade({ id: "sell-1", side: "sell", quantity: 5, price: 250, time: time + 120 }));
  assert.equal(paperPortfolio(account).positions[0].costCents, 225000);
  account = addPaperTrade(account, trade({ id: "sell-2", side: "sell", quantity: 15, price: 150, time: time + 180 }));
  const result = paperPortfolio(account);
  assert.equal(result.positions.length, 0);
  assert.equal(result.realizedCents, 50000);
  assert.equal(result.cashCents, 1050000);
});

test("fractional shares retain six decimals and round cash to cents", () => {
  let account = addPaperTrade(newPaperAccount(), trade({ quantity: .333333, price: 100 }));
  assert.equal(paperPortfolio(account).positions[0].quantity, .333333);
  assert.equal(paperPortfolio(account).cashCents, 996667);
  account = addPaperTrade(account, trade({ id: "close", side: "sell", quantity: .333333, price: 100, time: time + 1 }));
  assert.equal(paperPortfolio(account).cashCents, 1000000);
  assert.equal(paperPortfolio(account).positions.length, 0);
});

test("overspending, short sales, invalid numbers, duplicate IDs and future entries are rejected", () => {
  const account = addPaperTrade(newPaperAccount(), trade());
  assert.throws(() => addPaperTrade(account, trade({ id: "large", quantity: 1000 })), /Not enough virtual cash/);
  assert.throws(() => addPaperTrade(account, trade({ id: "short", side: "sell", quantity: 11, time: time + 1 })), /cannot sell more/);
  assert.throws(() => addPaperTrade(account, trade()), /invalid values/);
  for (const fields of [{ quantity: 0 }, { quantity: -.5 }, { quantity: .0000001 }, { price: Infinity }, { price: NaN }, { feeCents: -1 }, { time: Date.now() / 1000 + 3600 }, { quoteTime: time + 100 }]) {
    assert.throws(() => addPaperTrade(newPaperAccount(), trade(fields)), /invalid values|at least/);
  }
});

test("backdated trades replay by execution time and cannot sell before a holding exists", () => {
  const account = addPaperTrade(newPaperAccount(), trade({ time: time + 120 }));
  assert.throws(() => addPaperTrade(account, trade({ id: "earlier-sell", side: "sell", quantity: 1, time })), /at that time/);
  const next = addPaperTrade(account, trade({ id: "earlier-buy", quantity: 1, time }));
  assert.equal(paperPortfolio(next).positions[0].quantity, 11);
});

test("virtual cash funding adds buying power without changing trading profit", () => {
  const account = fundPaperAccount(newPaperAccount(), 500);
  assert.equal(account.fundingCents, 1050000);
  assert.equal(paperPortfolio(account).realizedCents, 0);
  assert.equal(valuePaperPortfolio(account, {}).equityCents, 1050000);
  assert.throws(() => fundPaperAccount(account, -1), /positive/);
});

test("missing quotes do not create a false portfolio loss", () => {
  const account = addPaperTrade(newPaperAccount(), trade());
  const result = valuePaperPortfolio(account, {});
  assert.deepEqual(result.missing, ["NVDA"]);
  assert.equal(result.equityCents, null);
  assert.equal(result.unrealizedCents, null);
});

test("local storage round-trips a portfolio and rejects corrupt saved trades", () => {
  const account = addPaperTrade(newPaperAccount(), trade());
  assert.deepEqual(readPaperAccount(JSON.stringify(account)), account);
  assert.equal(readPaperAccount(null).fundingCents, 1000000);
  assert.throws(() => readPaperAccount("not-json"), /could not be read/);
  assert.throws(() => readPaperAccount(JSON.stringify({ ...account, fundingCents: -1 })), /could not be read/);
  assert.throws(() => readPaperAccount(JSON.stringify({ ...account, trades: [trade({ side: "sell" })] })), /could not be read/);
});

test("broker confirmation retains eight-decimal shares, the USD fill and original EUR cost", () => {
  const fxRate = 1.2;
  const fill = trade({ ticker: "TEST", name: "Example company", quantity: .12345678, price: 300, fxRate, feeCurrency: "EUR", originalFeeCents: 10, feeCents: Math.round(10 * fxRate) });
  const account = addPaperTrade(newPaperAccount(), fill);
  const portfolio = paperPortfolio(account);
  assert.equal(portfolio.positions[0].quantity, .12345678);
  assert.equal(portfolio.positions[0].euroCostCents, 3096);
  assert.equal(portfolio.positions[0].costCents, 3716);
  assert.equal(portfolio.cashCents, 1000000 - 3716);
  // Separate reporting currencies can produce different returns on the same shares.
  const value = valuePaperPosition(portfolio.positions[0], 350, 1.1);
  assert.notEqual(value.euroReturnPercent.toFixed(2), value.returnPercent.toFixed(2));
  const comparison = valuePaperPosition({ ticker: "TEST", name: "Example", quantity: .5, costCents: 12500, euroCostCents: 10000 }, 276.48, 1.2);
  assert.equal(comparison.euroValueCents, 11520);
  assert.equal(comparison.euroPnlCents, 1520);
  assert.equal(comparison.euroReturnPercent.toFixed(2), "15.20");
});

test("partial sells preserve proportionate original EUR cost and a full close clears it", () => {
  let account = addPaperTrade(newPaperAccount(), trade({ fxRate: 1.25 }));
  account = addPaperTrade(account, trade({ id: "partial", side: "sell", quantity: 4, price: 120, time: time + 1 }));
  assert.equal(paperPortfolio(account).positions[0].euroCostCents, 48000);
  account = addPaperTrade(account, trade({ id: "close", side: "sell", quantity: 6, price: 120, time: time + 2 }));
  account = addPaperTrade(account, trade({ id: "reopen", quantity: 1, fxRate: 1.1, price: 110, time: time + 3 }));
  assert.equal(paperPortfolio(account).positions[0].euroCostCents, 10000);
});

test("existing USD-only trades do not invent a historical exchange rate or EUR return", () => {
  const account = addPaperTrade(newPaperAccount(), trade());
  const position = paperPortfolio(account).positions[0];
  assert.equal(position.euroCostCents, null);
  assert.equal(valuePaperPosition(position, 120, 1.1).euroReturnPercent, null);
  assert.equal(valuePaperPosition(position, 120).euroPnlCents, null);
  assert.equal(valuePaperPosition(position, 120).returnPercent, 20);
});

test("editing a saved fill replaces it, preserves shares and recalculates cash and profit", () => {
  const original = trade({ quantity: .123456, price: 320 });
  const account = addPaperTrade(newPaperAccount(), original);
  const corrected = editPaperTrade(account, { ...original, price: 300, quantity: .12345678, fxRate: 1.2, feeCurrency: "EUR", originalFeeCents: 10, feeCents: 12 });
  assert.equal(corrected.trades.length, 1);
  assert.equal(corrected.trades[0].id, original.id);
  assert.equal(corrected.trades[0].price, 300);
  assert.equal(paperPortfolio(corrected).positions[0].euroCostCents, 3096);
  assert.equal(paperPortfolio(corrected).positions[0].quantity, .12345678);
  assert.equal(account.trades[0].price, 320);
  assert.ok(paperPortfolio(corrected).cashCents > paperPortfolio(account).cashCents);
});

test("invalid corrections leave the original ledger unchanged and protect subsequent sells", () => {
  let account = addPaperTrade(newPaperAccount(), trade());
  account = addPaperTrade(account, trade({ id: "sell", side: "sell", quantity: 8, time: time + 60 }));
  assert.throws(() => editPaperTrade(account, trade({ quantity: 7 })), /cannot sell more/);
  assert.throws(() => editPaperTrade(account, trade({ id: "missing" })), /no longer exists/);
  assert.throws(() => editPaperTrade(account, trade({ ticker: "IBM" })), /original company/);
  assert.equal(account.trades[0].quantity, 10);
});

test("invalid FX, unsupported share precision and inconsistent EUR fee conversions are rejected", () => {
  for (const patch of [{ fxRate: 0 }, { fxRate: Infinity }, { fxRate: -1 }, { quantity: .123456789 }, { fxRate: 1.2, feeCurrency: "EUR", originalFeeCents: 10, feeCents: 500 }]) {
    assert.throws(() => addPaperTrade(newPaperAccount(), trade(patch)), /invalid|FX rate/);
  }
  assert.throws(() => readPaperAccount(JSON.stringify({ ...newPaperAccount(), eurUsdOverride: { rate: -1, asOf: time } })), /could not be read/);
});
