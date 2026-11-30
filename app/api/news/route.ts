import { NextRequest, NextResponse } from "next/server";

function formatDate(date: Date) {
  return date.toISOString().split("T")[0];
}

export async function GET(request: NextRequest) {
  const ticker = request.nextUrl.searchParams.get("ticker")?.trim().toUpperCase();
  const apiKey = process.env.FINNHUB_API_KEY?.trim();

  if (!ticker || !/^[A-Z0-9.:-]{1,15}$/.test(ticker)) {
    return NextResponse.json({ error: "A valid ticker is required." }, { status: 400 });
  }

  if (!apiKey) {
    return NextResponse.json({ error: "Finnhub API key is missing." }, { status: 500 });
  }

  const today = new Date();
  const sevenDaysAgo = new Date(today);
  sevenDaysAgo.setDate(today.getDate() - 7);

  try {
    const response = await fetch(
      `https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(ticker)}&from=${formatDate(sevenDaysAgo)}&to=${formatDate(today)}`,
      { headers: { "X-Finnhub-Token": apiKey }, cache: "no-store", signal: AbortSignal.timeout(12000) },
    );

    if (!response.ok) {
      return NextResponse.json(
        { error: "Could not retrieve company news." },
        { status: response.status },
      );
    }

    const data = await response.json();
    return NextResponse.json(Array.isArray(data) ? data.slice(0, 10) : []);
  } catch {
    return NextResponse.json({ error: "The market data provider is unavailable. Please try again." }, { status: 502 });
  }
}
