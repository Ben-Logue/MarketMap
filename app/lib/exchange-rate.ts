export type EuroRate = { rate: number; date: string; source: string };
export function parseEuroRate(payload: unknown, now = Date.now()): EuroRate {
  if (!payload || typeof payload !== "object") throw new Error("The EUR exchange rate response was invalid.");
  const data = payload as { base?: string; quote?: string; date?: string; rate?: number };
  const time = typeof data.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? Date.parse(`${data.date}T00:00:00Z`) : NaN;
  if (data.base !== "EUR" || data.quote !== "USD" || typeof data.rate !== "number" || !Number.isFinite(data.rate) || data.rate <= 0 || data.rate > 1000 || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== data.date || time > now || now - time > 10 * 86400000) throw new Error("A recent EUR/USD reference rate is unavailable.");
  return { rate: data.rate, date: data.date!, source: "ECB reference rate via Frankfurter" };
}
