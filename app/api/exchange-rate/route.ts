import { NextResponse } from "next/server";
import { createAsyncCache } from "../../lib/async-cache";
import { parseEuroRate, type EuroRate } from "../../lib/exchange-rate";

const cache = createAsyncCache<EuroRate>(60 * 60000, { maxEntries: 1 });
export async function GET() {
  try {
    const rate = await cache.get("EUR/USD", async () => {
      const response = await fetch("https://api.frankfurter.dev/v2/providers/ecb/rate/eur/usd", { cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error("Reference rate unavailable");
      return parseEuroRate(await response.json());
    });
    // Check freshness even when the provider response is cached.
    parseEuroRate({ base: "EUR", quote: "USD", rate: rate.rate, date: rate.date });
    return NextResponse.json(rate);
  } catch { return NextResponse.json({ error: "The EUR reference rate could not be loaded. Enter your broker's current EUR/USD rate to compare euro returns." }, { status: 502 }); }
}
