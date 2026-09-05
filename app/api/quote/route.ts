import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const ticker = request.nextUrl.searchParams.get("ticker");
  const apiKey = process.env.FINNHUB_API_KEY;

  if (!ticker) {
    return NextResponse.json(
      { error: "A ticker is required." },
      { status: 400 },
    );
  }

  if (!apiKey) {
    return NextResponse.json(
      { error: "Finnhub API key is missing." },
      { status: 500 },
    );
  }

  const response = await fetch(
    `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(
      ticker.toUpperCase(),
    )}&token=${apiKey}`,
    { cache: "no-store" },
  );

  if (!response.ok) {
    return NextResponse.json(
      { error: "Could not retrieve the stock price." },
      { status: response.status },
    );
  }

  const data = await response.json();

  return NextResponse.json(data);
}