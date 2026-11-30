import { NextRequest, NextResponse } from "next/server";
import { alpacaCredentials, AlpacaError, createAlpacaClient } from "../../lib/alpaca";

export async function GET(request: NextRequest) {
  const ticker = request.nextUrl.searchParams.get("ticker")?.trim().toUpperCase();
  const apiKey = process.env.FINNHUB_API_KEY?.trim();

  if (!ticker || !/^[A-Z0-9.:-]{1,15}$/.test(ticker)) {
    return NextResponse.json({ error: "A valid ticker is required." }, { status: 400 });
  }

  try {
    const credentials = alpacaCredentials();
    if (credentials) return NextResponse.json(await createAlpacaClient(credentials).quote(ticker), { headers: { "Cache-Control": "no-store" } });
  } catch (issue) {
    const error = issue instanceof AlpacaError ? issue : new AlpacaError("Alpaca prices could not be loaded.");
    return NextResponse.json({ error: error.message, retryAfter: error.retryAfter }, { status: error.status, headers: error.retryAfter ? { "Retry-After": String(error.retryAfter) } : undefined });
  }

  if (!apiKey) {
    return NextResponse.json({ error: "Finnhub API key is missing." }, { status: 500 });
  }

  try {
    const response = await fetch(
      `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(ticker)}`,
      { headers: { "X-Finnhub-Token": apiKey }, cache: "no-store", signal: AbortSignal.timeout(12000) },
    );

    if (!response.ok) {
      return NextResponse.json(
        { error: "Could not retrieve the stock price." },
        { status: response.status },
      );
    }

    return NextResponse.json({ ...await response.json(), source: "Finnhub", warning: "Alpaca is not connected. Add your Alpaca key and secret to enable its price feeds.", fetchedAt: Math.floor(Date.now() / 1000) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "The market data provider is unavailable. Please try again." }, { status: 502 });
  }
}
