import assert from "node:assert/strict";
import test from "node:test";
import { normalizeLogoTicker, profileLogoUrl, publicLogoUrl } from "./company-logo.ts";

test("logos support companies beyond the starter list and normalize ticker case", () => {
  assert.equal(normalizeLogoTicker(" nflx "), "NFLX");
  assert.equal(publicLogoUrl("NFLX"), "https://static2.finnhub.io/file/publicdatany/finnhubimage/stock_logo/NFLX.png");
  assert.ok(publicLogoUrl("BRK.B").endsWith("BRK.B.png"));
});

test("invalid symbols cannot become image paths", () => {
  for (const ticker of ["", "../secret", "bad ticker", "AAPL?token=secret", "X".repeat(16)]) {
    assert.equal(normalizeLogoTicker(ticker), null);
    assert.equal(publicLogoUrl(ticker), null);
  }
});

test("profile URLs can resolve a company whose logo uses another ticker", () => {
  const logo = "https://static2.finnhub.io/file/publicdatany/finnhubimage/stock_logo/GOOG.png";
  assert.equal(profileLogoUrl({ ticker: "GOOGL", logo }), logo);
  for (const data of [null, {}, { logo: "" }, { logo: 1 }]) assert.equal(profileLogoUrl(data), null);
});

test("only public Finnhub HTTPS images without embedded credentials are accepted", () => {
  for (const logo of [
    "javascript:alert(1)", "http://static2.finnhub.io/logo.png", "https://example.com/logo.png",
    "https://static2.finnhub.io.example.com/logo.png", "https://user:secret@static2.finnhub.io/logo.png",
    "https://static2.finnhub.io/logo.png?token=secret", "https://static2.finnhub.io/logo.png?apiKey=secret",
    "https://static2.finnhub.io:8443/logo.png",
  ]) assert.equal(profileLogoUrl({ logo }), null);
});
