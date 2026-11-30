export type DirectoryStock = { ticker: string; name: string; exchange: string; type: string };
export type DirectoryPage = { stocks: DirectoryStock[]; total: number; universeTotal: number; offset: number; nextOffset: number | null };

export function parseStockDirectory(data: unknown): DirectoryStock[] {
  if (!Array.isArray(data)) throw new Error("The stock directory response was invalid.");
  const found = new Map<string, DirectoryStock>();
  for (const row of data) {
    if (!row || typeof row.symbol !== "string" || !/^[A-Z0-9.:-]{1,15}$/.test(row.symbol) || typeof row.description !== "string" || !row.description.trim()) continue;
    if (!/^(Common Stock|ADR|REIT|MLP|NY Reg Shrs)$/i.test(row.type ?? "") || (row.currency && row.currency !== "USD")) continue;
    found.set(row.symbol, { ticker: row.symbol, name: row.description, exchange: typeof row.mic === "string" ? row.mic : "US", type: row.type });
  }
  return [...found.values()].sort((a, b) => a.ticker.localeCompare(b.ticker));
}

export function searchStockDirectory(stocks: DirectoryStock[], query: string, offset = 0, limit = 25): DirectoryPage {
  const aliases: Record<string, string> = { GOOGLE: "ALPHABET", FACEBOOK: "META PLATFORMS" };
  const normalized = query.trim().toUpperCase();
  const text = aliases[normalized] ?? normalized;
  const rank = (stock: DirectoryStock) => stock.ticker === text ? 0 : stock.ticker.startsWith(text) ? 1 : stock.name.toUpperCase().startsWith(text) ? 2 : 3;
  const matches = text ? stocks.filter(stock => `${stock.ticker} ${stock.name}`.toUpperCase().includes(text)).sort((a, b) => rank(a) - rank(b) || a.ticker.localeCompare(b.ticker)) : stocks;
  return { stocks: matches.slice(offset, offset + limit), total: matches.length, universeTotal: stocks.length, offset, nextOffset: offset + limit < matches.length ? offset + limit : null };
}
