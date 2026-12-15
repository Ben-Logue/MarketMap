import assert from "node:assert/strict";
import test from "node:test";
import { chartViewport, zoomChart } from "./chart-viewport.ts";

test("zoom starts with the full day and clamps to available bars and minimum time span", () => {
  assert.deepEqual(chartViewport(0, 86400), { start: 0, end: 86400, span: 86400, zoom: 1, maxZoom: 72 });
  assert.equal(chartViewport(0, 86400, 2).span, 43200);
  assert.equal(chartViewport(0, 86400, 1000).span, 1200);
  assert.equal(chartViewport(0, 86400, -10).zoom, 1);
});
test("panning stays inside the loaded window while the current clock can keep advancing", () => {
  assert.equal(chartViewport(1000, 87400, 4, 999999).end, 87400);
  assert.equal(chartViewport(1000, 87400, 4, -999999).start, 1000);
  assert.equal(chartViewport(1000, 87400, 4, 50000).end, 50000);
  assert.equal(chartViewport(1001, 87401, 4, 50000).end, 50000);
});
test("pointer-centred zoom preserves the time underneath the pointer", () => {
  const view = chartViewport(0, 86400);
  const next = zoomChart(view, 4, .5);
  const zoomed = chartViewport(0, 86400, next.zoom, next.end);
  assert.equal(zoomed.start + zoomed.span * .5, 43200);
  const latest = zoomChart(view, 4);
  assert.equal(latest.end, 86400);
});
test("a short history never zooms past its available span", () => {
  const view = chartViewport(1000, 1300, 20);
  assert.equal(view.zoom, 1);
  assert.equal(view.maxZoom, 1);
  assert.ok(Number.isFinite(view.start));
});
