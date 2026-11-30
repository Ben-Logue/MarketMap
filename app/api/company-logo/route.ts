import { NextRequest, NextResponse } from "next/server";
import { createAsyncCache } from "../../lib/async-cache";
import { normalizeLogoTicker, profileLogoUrl } from "../../lib/company-logo";

const profiles = createAsyncCache<{ logo: string | null }>(24 * 60 * 60 * 1000, { maxEntries: 500 });
const requests = new Map<string, number[]>();
class LogoRequestError extends Error {
  status: number;
  constructor(status: number) { super("Company logo lookup unavailable."); this.status = status; }
}

export async function GET(request: NextRequest) {
  const ticker = normalizeLogoTicker(request.nextUrl.searchParams.get("ticker") ?? "");
  if (!ticker) return NextResponse.json({ error: "A valid ticker is required." }, { status: 400 });
  const token = process.env.FINNHUB_API_KEY?.trim();
  if (!token) return NextResponse.json({ logo: null });
  try {
    const result = await profiles.get(`${token}:${ticker}`, async () => {
      // Logo fallbacks get a small allowance so browsing a page cannot exhaust
      // Finnhub's quota needed by quotes, news, and company discovery.
      const recent = (requests.get(token) ?? []).filter(time => time > Date.now() - 60000);
      if (recent.length >= 10) throw new LogoRequestError(429);
      requests.set(token, [...recent, Date.now()]);
      const response = await fetch(`https://finnhub.io/api/v1/stock/profile2?symbol=${encodeURIComponent(ticker)}`, { headers: { "X-Finnhub-Token": token }, cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new LogoRequestError(response.status === 429 ? 429 : 502);
      return { logo: profileLogoUrl(await response.json()) };
    });
    return NextResponse.json(result);
  } catch (issue) {
    const status = issue instanceof LogoRequestError ? issue.status : 502;
    return NextResponse.json({ logo: null }, { status, headers: status === 429 ? { "Retry-After": "60" } : undefined });
  }
}
