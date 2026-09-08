import { NextRequest, NextResponse } from "next/server";

function formatDate(date: Date) {
  return date.toISOString().split("T")[0];
}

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

  const today = new Date();
  const sevenDaysAgo = new Date();

  sevenDaysAgo.setDate(today.getDate() - 7);

  const response = await fetch(
    `https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(
      ticker.toUpperCase(),
    )}&from=${formatDate(sevenDaysAgo)}&to=${formatDate(today)}&token=${apiKey}`,
    { cache: "no-store" },
  );

  if (!response.ok) {
    return NextResponse.json(
      { error: "Could not retrieve company news." },
      { status: response.status },
    );
  }

  const data = await response.json();

  return NextResponse.json(Array.isArray(data) ? data.slice(0, 10) : []);
}