import assert from "node:assert/strict";
import test from "node:test";
import { createAlpacaClient, parseAlpacaBars, snapshotQuote } from "./alpaca.ts";

const now = Date.parse("2026-11-30T10:15:00Z") / 1000;
const credentials = { key: "test-key", secret: "test-secret", plan: "plus" };
const bar = (t, c = 100) => ({ t, o: c, h: c + 1, l: c - 1, c });
const trade = (t, p) => ({ latestTrade: { t, p } });
const day = { ...trade("2026-11-30T10:14:00Z", 110), dailyBar: bar("2026-11-27T05:00:00Z", 100), prevDailyBar: bar("2026-11-26T05:00:00Z", 95) };

test("newer premarket price wins over overnight, preserving timestamps and previous session close", () => {
  const quote = snapshotQuote(day, trade("2026-11-30T08:59:00Z", 108), "sip", "boats", now);
  assert.equal(quote.c, 110);
  assert.equal(quote.t, Date.parse("2026-11-30T10:14:00Z") / 1000);
  assert.equal(quote.fetchedAt, now);
  assert.equal(quote.pc, 100);
  assert.ok(Math.abs(quote.dp - 10) < 1e-10);
  assert.equal(quote.feed, "sip");
});

test("newer Blue Ocean trade wins and uses the close before the overnight session", () => {
  const clock = Date.parse("2026-12-01T02:00:00Z") / 1000;
  const regular = { ...trade("2026-12-01T00:59:00Z", 110), dailyBar: bar("2026-11-30T05:00:00Z", 105), prevDailyBar: bar("2026-11-27T05:00:00Z", 100) };
  const quote = snapshotQuote(regular, trade("2026-12-01T01:59:00Z", 111), "sip", "boats", clock);
  assert.equal(quote.c, 111);
  assert.equal(quote.pc, 105);
  assert.equal(quote.feed, "boats");
  assert.match(quote.source, /Blue Ocean/);
});

test("regular-session daily change uses previous daily bar, not today's close", () => {
  const clock = Date.parse("2026-11-30T18:00:00Z") / 1000;
  const quote = snapshotQuote({ ...day, ...trade("2026-11-30T17:59:00Z", 112), dailyBar: bar("2026-11-30T05:00:00Z", 111), prevDailyBar: bar("2026-11-27T05:00:00Z", 100) }, undefined, "sip", "boats", clock);
  assert.equal(quote.pc, 100);
});

test("missing, malformed and future trades do not manufacture a current quote", () => {
  for (const sample of [undefined, {}, trade("invalid", 100), trade("2026-11-30T10:16:00Z", 100), trade("2026-11-30T10:14:00Z", 0)]) {
    assert.throws(() => snapshotQuote(sample, undefined, "sip", "boats", now), /no last-trade/);
  }
});

test("intraday bars retain only completed intervals and reject malformed OHLC and pagination", () => {
  const candles = parseAlpacaBars({ bars: { MU: [bar("2026-11-30T10:05:00Z"), bar("2026-11-30T10:10:00Z"), bar("2026-11-30T10:15:00Z")] } }, "MU", now);
  assert.equal(candles.length, 2);
  assert.equal(candles.at(-1).time, now - 300);
  assert.throws(() => parseAlpacaBars({ bars: { MU: [{ ...bar("2026-11-30T10:05:00Z"), l: 200 }] } }, "MU", now), /invalid/);
  assert.throws(() => parseAlpacaBars({ bars: {}, next_page_token: "more" }, "MU", now), /incomplete/);
  assert.throws(() => parseAlpacaBars({ bars: { MU: [bar("2026-11-30T10:05:00Z"), bar("2026-11-30T10:05:00Z")] } }, "MU", now), /duplicate/);
});

test("paid feed denial falls back with explicit limited and delayed coverage labels", async () => {
  const feeds = [];
  const client = createAlpacaClient(credentials, { now: () => now, fetcher: async (url, init) => {
    const feed = new URL(url).searchParams.get("feed"); feeds.push(feed);
    assert.equal(init.headers["APCA-API-KEY-ID"], credentials.key);
    assert.equal(init.headers["APCA-API-SECRET-KEY"], credentials.secret);
    assert.ok(!url.includes(credentials.secret));
    if (["sip", "boats"].includes(feed)) return new Response("denied", { status: 403 });
    return Response.json({ MU: feed === "iex" ? day : trade("2026-11-30T08:59:00Z", 108) });
  } });
  const quote = await client.quote("MU");
  assert.deepEqual(feeds.sort(), ["boats", "delayed_sip", "iex", "overnight", "sip"]);
  assert.equal(quote.feed, "iex");
  assert.match(quote.warning, /Free data/);
  assert.match(quote.warning, /15-minute delayed/);
  assert.ok(!JSON.stringify(quote).includes(credentials.secret));
});

test("basic intraday joins live IEX, delayed consolidated and delayed BOATS history", async () => {
  const client = createAlpacaClient({ ...credentials, plan: "basic" }, { now: () => now, fetcher: async url => {
    const query = new URL(url).searchParams;
    if (query.get("feed") === "boats") {
      assert.equal(Date.parse(query.get("end")) / 1000, now - 960);
      return Response.json({ bars: { MU: [bar("2026-11-30T08:55:00Z", 99)] } });
    }
    if (query.get("feed") === "sip") {
      assert.equal(Date.parse(query.get("end")) / 1000, now - 960);
      return Response.json({ bars: { MU: [bar("2026-11-30T09:50:00Z", 101)] } });
    }
    assert.equal(query.get("feed"), "iex");
    return Response.json({ bars: { MU: [bar("2026-11-30T10:05:00Z", 100)] } });
  } });
  const data = await client.intraday("MU");
  assert.equal(data.candles.length, 3);
  assert.match(data.source, /IEX.*all US exchanges.*Blue Ocean/);
  assert.match(data.candles[1].provider, /All US exchanges.*15-minute delayed/);
  assert.match(data.warning, /15-minute delayed/);
  assert.match(data.candles[0].provider, /Blue Ocean/);
});

test("authentication and rate limits return actionable errors without provider bodies or secrets", async () => {
  for (const status of [401, 429]) {
    const client = createAlpacaClient(credentials, { fetcher: async () => new Response("private provider details", { status, headers: { "Retry-After": "30" } }) });
    await assert.rejects(client.quote("MU"), issue => {
      assert.equal(issue.status, status);
      assert.ok(!issue.message.includes("private provider details"));
      if (status === 429) assert.equal(issue.retryAfter, 30);
      return true;
    });
  }
});


test("free delayed premarket snapshot replaces an older overnight price without paid requests", async () => {
  const feeds = [];
  const client = createAlpacaClient({ ...credentials, plan: "basic" }, { now: () => now, fetcher: async url => {
    const feed = new URL(url).searchParams.get("feed"); feeds.push(feed);
    assert.ok(!["sip", "boats"].includes(feed));
    return Response.json({ MU: feed === "delayed_sip" ? { ...day, ...trade("2026-11-30T09:58:00Z", 111) } : trade(feed === "iex" ? "2026-11-27T21:59:00Z" : "2026-11-30T08:59:00Z", 100) });
  } });
  const quote = await client.quote("MU");
  assert.equal(quote.c, 111);
  assert.equal(quote.t, Date.parse("2026-11-30T09:58:00Z") / 1000);
  assert.equal(quote.fetchedAt, now);
  assert.equal(quote.feed, "delayed_sip");
  assert.match(quote.source, /15-minute delayed/);
  assert.deepEqual(feeds.sort(), ["delayed_sip", "iex", "overnight"]);
});

test("fresh free IEX trades win over the delayed consolidated snapshot", async () => {
  const client = createAlpacaClient({ ...credentials, plan: "basic" }, { now: () => now, fetcher: async url => {
    const feed = new URL(url).searchParams.get("feed");
    return Response.json({ MU: feed === "iex" ? day : trade("2026-11-30T09:58:00Z", 105) });
  } });
  assert.equal((await client.quote("MU")).feed, "iex");
});

test("a failed delayed feed does not erase an available free quote", async () => {
  const client = createAlpacaClient({ ...credentials, plan: "basic" }, { now: () => now, fetcher: async url => {
    const feed = new URL(url).searchParams.get("feed");
    if (feed === "delayed_sip") return new Response("temporarily unavailable", { status: 503 });
    return Response.json({ MU: day });
  } });
  const quote = await client.quote("MU");
  assert.equal(quote.c, 110);
  assert.match(quote.warning, /temporarily unavailable/);
});

test("delayed history omits a five-minute bar that is not complete at the delay cutoff", async () => {
  const client = createAlpacaClient({ ...credentials, plan: "basic" }, { now: () => now, fetcher: async url => {
    const feed = new URL(url).searchParams.get("feed");
    return Response.json({ bars: { MU: feed === "sip" ? [bar("2026-11-30T09:50:00Z"), bar("2026-11-30T09:55:00Z")] : [] } });
  } });
  const data = await client.intraday("MU");
  assert.equal(data.candles.length, 1);
  assert.equal(data.candles[0].time, Date.parse("2026-11-30T09:50:00Z") / 1000);
});

test("Monday intraday includes the last Friday observation to fill the closed part of the 24h view", async () => {
  const client = createAlpacaClient({ ...credentials, plan: "basic" }, { now: () => now, fetcher: async url => {
    const query = new URL(url).searchParams;
    if (query.get("feed") === "sip") {
      assert.equal(Date.parse(query.get("start")) / 1000, now - 8 * 86400);
      return Response.json({ bars: { MU: [bar("2026-11-25T20:55:00Z", 98), bar("2026-11-27T21:55:00Z", 100), bar("2026-11-30T09:50:00Z", 110)] } });
    }
    return Response.json({ bars: { MU: query.get("feed") === "boats" ? [bar("2026-11-30T01:00:00Z", 105)] : [] } });
  } });
  const data = await client.intraday("MU");
  assert.equal(data.candles.length, 3);
  assert.equal(data.candles[0].time, Date.parse("2026-11-27T21:55:00Z") / 1000);
  assert.equal(data.candles[0].close, 100);
  assert.equal(data.candles[1].time, Date.parse("2026-11-30T01:00:00Z") / 1000);
});
