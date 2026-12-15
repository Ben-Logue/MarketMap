export type ChartViewport = { start: number; end: number; span: number; zoom: number; maxZoom: number };
export function chartViewport(start: number, end: number, zoom = 1, requestedEnd: number | null = null, minimumSpan = 1200): ChartViewport {
  const fullSpan = Math.max(1, end - start);
  const maxZoom = Math.max(1, fullSpan / Math.max(1, minimumSpan));
  const factor = Math.max(1, Math.min(maxZoom, Number.isFinite(zoom) ? zoom : 1));
  const span = fullSpan / factor;
  const right = Math.max(start + span, Math.min(end, requestedEnd !== null && Number.isFinite(requestedEnd) ? requestedEnd : end));
  return { start: right - span, end: right, span, zoom: factor, maxZoom };
}
/** Keep the time under the pointer fixed when zooming with a wheel or keyboard. */
export function zoomChart(view: ChartViewport, nextZoom: number, pointer = 1) {
  const factor = Math.max(1, Math.min(view.maxZoom, nextZoom));
  const fraction = Math.max(0, Math.min(1, pointer));
  const anchor = view.start + view.span * fraction;
  const span = view.span * view.zoom / factor;
  return { zoom: factor, end: anchor + span * (1 - fraction) };
}
