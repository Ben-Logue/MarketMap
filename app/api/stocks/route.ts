import { NextRequest, NextResponse } from "next/server";
import { createAsyncCache } from "../../lib/async-cache";
import { parseStockDirectory, searchStockDirectory, type DirectoryStock } from "../../lib/stock-directory";

const directory = createAsyncCache<DirectoryStock[]>(24 * 60 * 60 * 1000, { maxEntries: 2 });

export async function GET(request: NextRequest) {
  const token = process.env.FINNHUB_API_KEY?.trim();
  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  const offset = Number(request.nextUrl.searchParams.get("offset") ?? 0);
  const limit = Number(request.nextUrl.searchParams.get("limit") ?? 25);
  if (query.length > 80 || !Number.isSafeInteger(offset) || offset < 0 || offset > 100000 || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) return NextResponse.json({ error: "Use a valid stock search and page size between 1 and 50." }, { status: 400 });
  if (!token) return NextResponse.json({ error: "Add FINNHUB_API_KEY to .env.local to search the US stock directory." }, { status: 503 });
  try {
    const stocks = await directory.get(token, async () => {
      const response = await fetch("https://finnhub.io/api/v1/stock/symbol?exchange=US&currency=USD", { headers: { "X-Finnhub-Token": token }, cache: "no-store", signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error("The Finnhub stock directory is unavailable. Please try again shortly.");
      return parseStockDirectory(await response.json());
    });
    return NextResponse.json(searchStockDirectory(stocks, query, offset, limit));
  } catch {
    return NextResponse.json({ error: "The stock directory could not be loaded. Please try again shortly." }, { status: 502 });
  }
}
