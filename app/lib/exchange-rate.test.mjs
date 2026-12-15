import assert from "node:assert/strict";
import test from "node:test";
import { parseEuroRate } from "./exchange-rate.ts";

const now = Date.parse("2026-11-30T12:00:00Z");
test("EUR/USD reference rates retain direction and source date across a weekend", () => {
  assert.deepEqual(parseEuroRate({ base: "EUR", quote: "USD", date: "2026-11-27", rate: 1.0957 }, now), { rate: 1.0957, date: "2026-11-27", source: "ECB reference rate via Frankfurter" });
});
test("wrong-direction, malformed, stale and future FX rates cannot value the portfolio", () => {
  const valid = { base: "EUR", quote: "USD", date: "2026-11-27", rate: 1.0957 };
  for (const patch of [{ base: "USD", quote: "EUR" }, { rate: 0 }, { rate: NaN }, { rate: "1.1" }, { date: "2026-11-01" }, { date: "2026-12-01" }, { date: "2026-11-31" }]) assert.throws(() => parseEuroRate({ ...valid, ...patch }, now), /unavailable/);
});
