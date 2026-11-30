import { NextResponse } from "next/server";
import { createAsyncCache } from "../../lib/async-cache";
import { normalizeMarketStatus, type MarketStatus } from "../../lib/live-market";

const statusCache = createAsyncCache<MarketStatus>(60000, { maxEntries: 2 });
export async function GET() {
  const token = process.env.MASSIVE_API_KEY?.trim();
  if (!token) return NextResponse.json({ error: "Market status is unavailable without MASSIVE_API_KEY." }, { status: 503 });
  try {
    const status = await statusCache.get(token, async () => {
      const response = await fetch("https://api.massive.com/v1/marketstatus/now", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error("Market status unavailable");
      return normalizeMarketStatus(await response.json());
    });
    return NextResponse.json(status);
  } catch { return NextResponse.json({ error: "Market status could not be checked." }, { status: 502 }); }
}
