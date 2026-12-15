import assert from "node:assert/strict";
import test from "node:test";
import { appendQuote, currentTimeline, normalizeMarketStatus, timelineObservationAt } from "./live-market.ts";

const friday = Date.parse("2026-11-27T22:00:00Z") / 1000;
const sunday = Date.parse("2026-11-29T14:00:00Z") / 1000;

test("closed-market chart reaches now while preserving the original last-price timestamp", () => {
  const timeline = currentTimeline([{ time: friday - 300, close: 350 }], [], sunday);
  assert.equal(timeline.start, sunday - 86400);
  assert.equal(timeline.end, sunday);
  assert.equal(timeline.last.time, friday);
  assert.equal(timeline.last.price, 350);
  assert.equal(timeline.points.at(-1).time, sunday);
  assert.equal(timeline.points.at(-1).originalTime, friday);
  assert.ok(timeline.points.every(point => point.held));
  assert.ok(timeline.segments.every(segment => segment.held));
});

test("new quote samples are observations, with a held-price tail through the next poll", () => {
  const quotes = [{ time: friday + 30, price: 351, source: "quote" }, { time: friday + 60, price: 352, source: "quote" }];
  const timeline = currentTimeline([{ time: friday - 300, close: 350 }], quotes, friday + 90);
  assert.equal(timeline.last.time, friday + 60);
  assert.equal(timeline.last.price, 352);
  assert.ok(timeline.segments.some(segment => !segment.held));
  assert.equal(timeline.segments.at(-1).held, true);
  assert.equal(timeline.segments.at(-1).to.time, friday + 90);
  assert.equal(timeline.segments.at(-1).to.originalTime, friday + 60);
});

test("an older quote cannot replace a newer after-hours bar", () => {
  const timeline = currentTimeline([{ time: friday - 300, close: 350 }], [{ time: friday - 3600, price: 340, source: "quote" }], sunday);
  assert.equal(timeline.last.price, 350);
  assert.equal(timeline.last.source, "bar");
});

test("a long gap is held flat until the next observed quote rather than inventing prices", () => {
  const timeline = currentTimeline([], [{ time: friday, price: 350, source: "quote" }, { time: sunday - 30, price: 355, source: "quote" }], sunday);
  const gap = timeline.segments[0];
  assert.equal(gap.held, true);
  assert.equal(gap.from.price, 350);
  assert.equal(gap.to.price, 350);
  assert.equal(gap.to.time, sunday - 30);
  assert.equal(timeline.last.price, 355);
});

test("duplicate and out-of-order quote timestamps do not manufacture new observations", () => {
  const first = appendQuote([], { c: 350, t: friday }, sunday);
  assert.equal(appendQuote(first, { c: 350, t: friday }, sunday), first);
  assert.equal(appendQuote(first, { c: 340, t: friday - 10 }, sunday), first);
  const corrected = appendQuote(first, { c: 351, t: friday }, sunday);
  assert.equal(corrected.length, 1);
  assert.equal(corrected[0].price, 351);
});

test("missing, invalid, and future prices never produce a current-time price line", () => {
  assert.equal(currentTimeline([], [], sunday).last, null);
  assert.equal(currentTimeline([], [], sunday).segments.length, 0);
  const empty = [];
  for (const quote of [{ c: 0, t: friday }, { c: NaN, t: friday }, { c: 350, t: 0 }, { c: 350, t: sunday + 10 }]) assert.equal(appendQuote(empty, quote, sunday), empty);
  assert.equal(currentTimeline([{ time: sunday + 300, close: 350 }], [{ time: sunday + 30, price: 351, source: "quote" }], sunday).last, null);
});

test("market status distinguishes regular, extended, closed, and unavailable states", () => {
  assert.equal(normalizeMarketStatus({ market: "open" }, sunday).state, "open");
  assert.equal(normalizeMarketStatus({ market: "closed", earlyHours: true }, sunday).state, "pre-market");
  assert.equal(normalizeMarketStatus({ market: "closed", afterHours: true }, sunday).state, "after-hours");
  assert.equal(normalizeMarketStatus({ market: "closed" }, sunday).state, "closed");
  assert.equal(normalizeMarketStatus(null, sunday).state, "unknown");
  assert.equal(normalizeMarketStatus({ error: "unavailable" }, sunday).state, "unknown");
  assert.equal(normalizeMarketStatus({ market: "closed" }, sunday).checkedAt, sunday);
});

test("Monday chart starts at the left edge with Friday's last known price until the 01:05 bar end", () => {
  const monday = Date.parse("2026-11-30T11:00:00Z") / 1000;
  const firstMondayBar = Date.parse("2026-11-30T01:00:00Z") / 1000;
  const timeline = currentTimeline([{ time: friday - 300, close: 350, provider: "Alpaca" }, { time: firstMondayBar, close: 355, provider: "Alpaca" }], [], monday);
  assert.equal(timeline.points[0].time, timeline.start);
  assert.equal(timeline.points[0].originalTime, friday);
  assert.equal(timeline.points[0].held, true);
  assert.equal(timeline.segments[0].from.time, timeline.start);
  assert.equal(timeline.segments[0].to.time, firstMondayBar + 300);
  assert.equal(timeline.segments[0].from.price, 350);
  assert.equal(timeline.segments[0].to.price, 350);
  assert.equal(timeline.segments[0].held, true);
  assert.equal(timeline.last.time, firstMondayBar + 300);
  assert.equal(timeline.last.price, 355);
});

test("missing earlier history never extends a later price backwards", () => {
  const monday = Date.parse("2026-11-30T11:00:00Z") / 1000;
  const firstMondayBar = Date.parse("2026-11-30T01:00:00Z") / 1000;
  const timeline = currentTimeline([{ time: firstMondayBar, close: 355 }], [], monday);
  assert.equal(timeline.points[0].time, firstMondayBar + 300);
  assert.ok(timeline.points[0].time > timeline.start);
  assert.equal(timeline.points[0].held, false);
});

test("hover near reopening still shows the held earlier price until the new observation", () => {
  const timeline = currentTimeline([{ time: friday - 300, close: 350 }], [{ time: sunday - 30, price: 355, source: "quote" }], sunday);
  const hovered = timelineObservationAt(timeline, sunday - 60);
  assert.equal(hovered.price, 350);
  assert.equal(hovered.held, true);
  assert.equal(hovered.originalTime, friday);
  assert.equal(timelineObservationAt(timeline, sunday - 30).price, 355);
});

test("hover before the first known observation remains unknown", () => {
  assert.equal(timelineObservationAt(currentTimeline([], [], sunday), sunday), null);
  const timeline = currentTimeline([], [{ time: sunday - 30, price: 355, source: "quote" }], sunday);
  assert.equal(timelineObservationAt(timeline, sunday - 60), null);
});
