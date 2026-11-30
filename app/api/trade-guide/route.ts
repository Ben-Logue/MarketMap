import { NextRequest, NextResponse } from "next/server";
import { calculateTradeGuide } from "../../lib/trade-guide";
import { loadMassiveHistory, MassiveDataError } from "../../lib/massive";

export async function GET(request: NextRequest) {
  const ticker = request.nextUrl.searchParams.get("ticker")?.trim().toUpperCase();
  if (!ticker || !/^[A-Z0-9.:-]{1,15}$/.test(ticker)) {
    return NextResponse.json({ error: "A valid ticker is required." }, { status: 400 });
  }
  const token = process.env.MASSIVE_API_KEY?.trim();
  if (!token) return NextResponse.json({ error: "Add MASSIVE_API_KEY to .env.local to load daily prices, or import a CSV." }, { status: 503 });
  try {
    const history = await loadMassiveHistory(ticker, token);
    return NextResponse.json({
      ticker,
      source: "Massive · split-adjusted daily prices",
      candles: history.candles,
      fetchedAt: history.fetchedAt,
      cached: history.cached,
      guide: calculateTradeGuide(history.candles),
    });
  } catch (error) {
    if (error instanceof MassiveDataError) return NextResponse.json(
      { error: error.message, ...(error.retryAfter ? { retryAfter: error.retryAfter } : {}) },
      { status: error.status, headers: error.retryAfter ? { "Retry-After": String(error.retryAfter) } : undefined },
    );
    return NextResponse.json({ error: "Daily price history could not be loaded. Try again or import a CSV." }, { status: 502 });
  }
}
