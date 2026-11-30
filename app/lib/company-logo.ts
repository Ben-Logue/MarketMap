export function normalizeLogoTicker(value: string): string | null {
  const ticker = value.trim().toUpperCase();
  return /^[A-Z0-9.:-]{1,15}$/.test(ticker) ? ticker : null;
}

export function publicLogoUrl(value: string): string | null {
  const ticker = normalizeLogoTicker(value);
  return ticker ? `https://static2.finnhub.io/file/publicdatany/finnhubimage/stock_logo/${encodeURIComponent(ticker)}.png` : null;
}

export function profileLogoUrl(data: unknown): string | null {
  if (!data || typeof data !== "object" || !("logo" in data) || typeof data.logo !== "string" || !data.logo.trim()) return null;
  try {
    const url = new URL(data.logo);
    if (url.protocol !== "https:" || !["static.finnhub.io", "static2.finnhub.io"].includes(url.hostname) || url.username || url.password || url.port) return null;
    if ([...url.searchParams.keys()].some(key => /^(token|api_?key|key)$/i.test(key))) return null;
    return url.href;
  } catch { return null; }
}
