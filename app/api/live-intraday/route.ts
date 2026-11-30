import { NextRequest, NextResponse } from "next/server";
import { alpacaCredentials, AlpacaError, createAlpacaClient } from "../../lib/alpaca";
import { createAsyncCache } from "../../lib/async-cache";

const cache = createAsyncCache<Awaited<ReturnType<ReturnType<typeof createAlpacaClient>["intraday"]>>>(30000);
export async function GET(request: NextRequest) {
  const ticker = request.nextUrl.searchParams.get("ticker")?.trim().toUpperCase();
  if (!ticker || !/^[A-Z0-9.:-]{1,15}$/.test(ticker)) return NextResponse.json({ error: "A valid ticker is required." }, { status: 400 });
  try {
    const credentials = alpacaCredentials();
    if (!credentials) return NextResponse.json({ connected: false, ticker, candles: [], source: "", warning: "Alpaca is not connected. Add your Alpaca key and secret in .env.local." }, { headers: { "Cache-Control": "no-store" } });
    const data = await cache.get(`${credentials.key}:${credentials.secret}:${credentials.plan}:${ticker}`, () => createAlpacaClient(credentials).intraday(ticker));
    return NextResponse.json({ ...data, connected: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (issue) {
    const error = issue instanceof AlpacaError ? issue : new AlpacaError("Alpaca intraday prices could not be loaded.");
    return NextResponse.json({ error: error.message, retryAfter: error.retryAfter }, { status: error.status, headers: error.retryAfter ? { "Retry-After": String(error.retryAfter) } : undefined });
  }
}
