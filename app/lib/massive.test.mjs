import assert from "node:assert/strict";
import test from "node:test";
import { createMassiveHistoryLoader, createMassiveIntradayLoader, marketDate, MassiveDataError, parseMassiveCandles, parseMassiveIntraday, validCompletedDate } from "./massive.ts";

const time = Date.parse("2026-11-26T12:00:00Z");
const bar = { t: Date.parse("2026-11-25T05:00:00Z"), o: 100, h: 103, l: 99, c: 102 };
const payload = { status: "OK", ticker: "AAPL", adjusted: true, resultsCount: 1, results: [bar] };
const reply = (data = payload) => Response.json(data);

test("Massive bars are validated, sorted, and converted from milliseconds to seconds", () => {
  const earlier = { ...bar, t: bar.t - 86400000 };
  const result = parseMassiveCandles({ ...payload, resultsCount: 2, results: [bar, earlier] }, "AAPL");
  assert.equal(result[0].time, earlier.t / 1000);
  assert.deepEqual(result[1], { time: bar.t / 1000, open: 100, high: 103, low: 99, close: 102 });
  assert.deepEqual(parseMassiveCandles({ status: "OK", ticker: "AAPL", resultsCount: 0 }, "AAPL"), []);
});

test("wrong symbols, unadjusted, paginated, duplicate, or malformed prices are rejected", () => {
  const invalid = [
    { ...payload, ticker: "MSFT" }, { ...payload, adjusted: false },
    { ...payload, next_url: "https://example.com" },
    { ...payload, resultsCount: 2 },
    { ...payload, resultsCount: 2, results: [bar, bar] },
    { ...payload, results: [{ ...bar, t: bar.t / 1000 }] },
    { ...payload, results: [{ ...bar, h: 98 }] },
    { ...payload, results: [{ ...bar, c: "102" }] },
    { ...payload, status: "ERROR" },
  ];
  for (const data of invalid) assert.throws(() => parseMassiveCandles(data, "AAPL"), error => error instanceof MassiveDataError && error.status === 502);
});

test("loader uses Massive with header authentication, adjusted daily data, and yesterday's end date", async () => {
  const load = createMassiveHistoryLoader({ now: () => time, fetcher: async (url, options) => {
    const request = new URL(url);
    assert.equal(request.hostname, "api.massive.com");
    assert.ok(request.pathname.endsWith("/AAPL/range/1/day/2025-11-26/2026-11-25"));
    assert.equal(request.searchParams.get("adjusted"), "true");
    assert.equal(request.searchParams.get("sort"), "asc");
    assert.equal(request.searchParams.has("apiKey"), false);
    assert.equal(options.headers.Authorization, "Bearer test-key");
    return reply();
  } });
  const result = await load("AAPL", "test-key");
  assert.equal(result.cached, false);
  assert.equal(result.fetchedAt, time / 1000);
});

test("simultaneous requests share one call and subsequent requests use cached prices", async () => {
  let calls = 0;
  const load = createMassiveHistoryLoader({ now: () => time, fetcher: async () => { calls++; return reply(); } });
  const [first, second] = await Promise.all([load("AAPL", "key"), load("AAPL", "key")]);
  assert.deepEqual(first.candles, second.candles);
  assert.equal(calls, 1);
  assert.equal((await load("AAPL", "key")).cached, true);
  assert.equal(calls, 1);
});

test("cache expires, changes at midnight, and is isolated by credentials and ticker", async () => {
  let clock = time;
  let calls = 0;
  const load = createMassiveHistoryLoader({ now: () => clock, ttlMs: 1000, fetcher: async url => {
    calls++;
    return reply({ ...payload, ticker: String(url).includes("/MSFT/") ? "MSFT" : "AAPL" });
  } });
  await load("AAPL", "key");
  clock += 1001;
  assert.equal((await load("AAPL", "key")).cached, false);
  await load("AAPL", "new-key");
  await load("MSFT", "new-key");
  assert.equal(calls, 4);
  const midnightLoad = createMassiveHistoryLoader({ now: () => clock, ttlMs: 864000000, fetcher: async () => { calls++; return reply(); } });
  await midnightLoad("AAPL", "key");
  clock += 86400000;
  assert.equal((await midnightLoad("AAPL", "key")).cached, false);
  assert.equal(calls, 6);
});

test("failed responses are not cached and authentication errors identify the provider", async () => {
  let calls = 0;
  const load = createMassiveHistoryLoader({ now: () => time, fetcher: async () => ++calls === 1 ? new Response("denied", { status: 401 }) : reply() });
  await assert.rejects(load("AAPL", "key"), error => error.status === 401 && /Massive/.test(error.message));
  assert.equal((await load("AAPL", "key")).cached, false);
  assert.equal(calls, 2);
});

test("rate-limit cooldown prevents repeated upstream calls and respects Retry-After", async () => {
  let clock = time, calls = 0;
  const load = createMassiveHistoryLoader({ now: () => clock, fetcher: async () => ++calls === 1 ? new Response("slow down", { status: 429, headers: { "Retry-After": "30" } }) : reply() });
  await assert.rejects(load("AAPL", "key"), error => error.status === 429 && error.retryAfter === 30);
  await assert.rejects(load("MSFT", "key"), error => error.status === 429 && error.retryAfter === 30);
  assert.equal(calls, 1);
  clock += 31000;
  assert.equal((await load("AAPL", "key")).cached, false);
  assert.equal(calls, 2);
});

test("invalid symbols and missing keys do not make upstream requests", async () => {
  const load = createMassiveHistoryLoader({ fetcher: async () => { assert.fail("Unexpected provider call"); } });
  await assert.rejects(load("bad ticker", "key"), error => error.status === 400);
  await assert.rejects(load("AAPL", ""), error => error.status === 503);
});

const minuteBar = { ...bar, t: Date.parse("2026-11-25T14:30:00Z") };
const minutePayload = { ...payload, resultsCount: 2, results: [minuteBar, { ...minuteBar, t: minuteBar.t + 300000, c: 101 }] };

test("1D parsing accepts multiple bars on the same day while daily parsing still rejects them", () => {
  const candles = parseMassiveIntraday(minutePayload, "AAPL", "2026-11-25");
  assert.equal(candles.length, 2);
  assert.equal(candles[1].time - candles[0].time, 300);
  assert.throws(() => parseMassiveCandles(minutePayload, "AAPL"));
});

test("1D parsing rejects duplicate timestamps, wrong session dates, and non-five-minute bars", () => {
  for (const results of [
    [minuteBar, minuteBar],
    [minuteBar, { ...minuteBar, t: minuteBar.t + 86400000 }],
    [minuteBar, { ...minuteBar, t: minuteBar.t + 60000 }],
  ]) assert.throws(() => parseMassiveIntraday({ ...minutePayload, results }, "AAPL", "2026-11-25"), error => error.status === 502);
});

test("completed dates use New York time across midnight and daylight saving changes", () => {
  assert.equal(marketDate(Date.parse("2026-11-28T02:00:00Z")), "2026-11-27");
  assert.equal(marketDate(Date.parse("2026-03-09T03:30:00Z")), "2026-03-08");
  assert.equal(validCompletedDate("2026-11-27", Date.parse("2026-11-28T02:00:00Z")), false);
  assert.equal(validCompletedDate("2026-11-27", Date.parse("2026-11-28T06:00:00Z")), true);
  assert.equal(validCompletedDate("2026-02-30", time), false);
  assert.equal(validCompletedDate("2026-11-26", time), false);
  assert.equal(validCompletedDate("2020-01-01", time), false);
});

test("1D loader requests an adjusted five-minute session with header authentication", async () => {
  const load = createMassiveIntradayLoader({ now: () => time, fetcher: async (url, options) => {
    const request = new URL(url);
    assert.ok(request.pathname.endsWith("/AAPL/range/5/minute/2026-11-25/2026-11-25"));
    assert.equal(request.searchParams.get("adjusted"), "true");
    assert.equal(request.searchParams.has("apiKey"), false);
    assert.equal(options.headers.Authorization, "Bearer test-key");
    return reply(minutePayload);
  } });
  const session = await load("AAPL", "test-key", "2026-11-25");
  assert.equal(session.sessionDate, "2026-11-25");
  assert.equal(session.candles.length, 2);
});

test("1D repeated and concurrent requests reuse the same session", async () => {
  let calls = 0;
  const load = createMassiveIntradayLoader({ now: () => time, fetcher: async () => { calls++; return reply(minutePayload); } });
  await Promise.all([load("AAPL", "key", "2026-11-25"), load("AAPL", "key", "2026-11-25")]);
  assert.equal((await load("AAPL", "key", "2026-11-25")).cached, true);
  assert.equal(calls, 1);
});

test("1D empty responses are not cached and cannot become a fabricated chart", async () => {
  let calls = 0;
  const load = createMassiveIntradayLoader({ now: () => time, fetcher: async () => ++calls === 1 ? reply({ ...payload, results: [], resultsCount: 0 }) : reply(minutePayload) });
  assert.equal((await load("AAPL", "key", "2026-11-25")).candles.length, 0);
  assert.equal((await load("AAPL", "key", "2026-11-25")).candles.length, 2);
  assert.equal(calls, 2);
});

test("1D limits respect cooldowns and invalid requests never contact Massive", async () => {
  let calls = 0;
  const load = createMassiveIntradayLoader({ now: () => time, fetcher: async () => { calls++; return new Response("limited", { status: 429, headers: { "Retry-After": "20" } }); } });
  await assert.rejects(load("AAPL", "key", "2026-11-25"), error => error.status === 429 && error.retryAfter === 20);
  await assert.rejects(load("MSFT", "key", "2026-11-25"), error => error.status === 429);
  await assert.rejects(load("AAPL", "key", "2026-11-26"), error => error.status === 400);
  await assert.rejects(load("invalid ticker", "key", "2026-11-25"), error => error.status === 400);
  await assert.rejects(load("AAPL", "", "2026-11-25"), error => error.status === 503);
  assert.equal(calls, 1);
});
