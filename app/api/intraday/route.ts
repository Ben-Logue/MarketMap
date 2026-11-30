import { NextRequest, NextResponse } from "next/server";
import { loadMassiveHistory, loadMassiveIntraday, marketDate, MassiveDataError, validCompletedDate } from "../../lib/massive";

export async function GET(request: NextRequest) {
  const ticker = request.nextUrl.searchParams.get("ticker")?.trim().toUpperCase();
  let date = request.nextUrl.searchParams.get("date") ?? "";
  if (!ticker || !/^[A-Z0-9.:-]{1,15}$/.test(ticker) || (date && !validCompletedDate(date))) return NextResponse.json({ error: "A valid ticker and completed session date are required." }, { status: 400 });
  const token = process.env.MASSIVE_API_KEY?.trim();
  if (!token) return NextResponse.json({ error: "Add MASSIVE_API_KEY to .env.local to load the 1D chart." }, { status: 503 });
  try {
    if (!date) {
      const history = await loadMassiveHistory(ticker, token);
      const completed = history.candles.filter(candle => marketDate(candle.time * 1000) < marketDate(Date.now()));
      const latest = completed[completed.length - 1];
      if (!latest) return NextResponse.json({ error: "No completed trading session is available for this stock." }, { status: 404 });
      date = marketDate(latest.time * 1000);
    }
    const session = await loadMassiveIntraday(ticker, token, date);
    return NextResponse.json({ ticker, ...session, source: "Massive · five-minute prices", completedSession: true, timezone: "America/New_York", includesExtendedHours: true });
  } catch (issue) {
    if (issue instanceof MassiveDataError) return NextResponse.json({ error: issue.message, ...(issue.retryAfter ? { retryAfter: issue.retryAfter } : {}) }, { status: issue.status, headers: issue.retryAfter ? { "Retry-After": String(issue.retryAfter) } : undefined });
    return NextResponse.json({ error: "The 1D chart could not be loaded. Please retry." }, { status: 502 });
  }
}
