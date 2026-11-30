import assert from "node:assert/strict";
import test from "node:test";
import { createAsyncCache } from "./async-cache.ts";

test("opening the same resource again reuses its result, including concurrent consumers", async () => {
  const cache = createAsyncCache(60000);
  let calls = 0;
  const fetchData = async () => ({ price: ++calls });
  const first = await Promise.all([cache.get("AAPL", fetchData), cache.get("AAPL", fetchData)]);
  assert.equal(calls, 1);
  assert.deepEqual(first, [{ price: 1 }, { price: 1 }]);
  await cache.get("MSFT", fetchData);
  assert.deepEqual(await cache.get("AAPL", fetchData), { price: 1 });
  assert.equal(calls, 2);
});

test("expired resources and explicit refreshes load fresh data", async () => {
  let clock = 0, calls = 0;
  const cache = createAsyncCache(100, { now: () => clock });
  const fetchData = async () => ++calls;
  assert.equal(await cache.get("AAPL", fetchData), 1);
  assert.equal(await cache.get("AAPL", fetchData, true), 2);
  clock = 101;
  assert.equal(cache.peek("AAPL"), undefined);
  assert.equal(await cache.get("AAPL", fetchData), 3);
});

test("failed automatic loads can be retried and never poison the cache", async () => {
  const cache = createAsyncCache(60000);
  await assert.rejects(cache.get("AAPL", async () => { throw new Error("temporary failure"); }));
  assert.equal(cache.peek("AAPL"), undefined);
  assert.equal(await cache.get("AAPL", async () => 42), 42);
});

test("the resource cache remains bounded", async () => {
  const cache = createAsyncCache(60000, { maxEntries: 2 });
  for (const key of ["AAPL", "MSFT", "GOOGL"]) await cache.get(key, async () => key);
  assert.equal(cache.peek("AAPL"), undefined);
  assert.equal(cache.peek("MSFT"), "MSFT");
});
