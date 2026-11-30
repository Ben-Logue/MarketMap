export type Stock = { ticker: string; name: string; price: number; change: number; sector: string; cap: string; pe: string; description: string };

// Preview values are deliberately fixed; live quotes come only from /api/quote.
export const stocks: Stock[] = [
  { ticker: "AAPL", name: "Apple Inc.", price: 175.43, change: 1.36, sector: "Technology", cap: "2.74T", pe: "28.3", description: "Apple designs and develops consumer electronics, software, and services. Its products include iPhone, Mac, iPad, and Apple Watch, alongside a growing ecosystem of digital services." },
  { ticker: "MSFT", name: "Microsoft Corp.", price: 415.12, change: 0.52, sector: "Technology", cap: "3.09T", pe: "36.8", description: "Microsoft develops software, cloud infrastructure, and productivity tools. Its businesses include Azure, Microsoft 365, Windows, and Xbox." },
  { ticker: "NVDA", name: "NVIDIA Corp.", price: 892.11, change: 2.14, sector: "Technology", cap: "2.23T", pe: "75.2", description: "NVIDIA designs graphics processors and accelerated computing platforms for artificial intelligence, data centers, gaming, and professional visualization." },
  { ticker: "TSLA", name: "Tesla Inc.", price: 261.34, change: -0.68, sector: "Consumer Cyclical", cap: "834.1B", pe: "64.1", description: "Tesla develops electric vehicles and energy generation and storage systems, including battery storage and solar products." },
  { ticker: "AMZN", name: "Amazon.com Inc.", price: 181.29, change: 1.21, sector: "Consumer Cyclical", cap: "1.88T", pe: "42.6", description: "Amazon operates global online retail, cloud computing through Amazon Web Services, digital advertising, and subscription services." },
  { ticker: "PLTR", name: "Palantir Technologies", price: 21.44, change: 5.82, sector: "Technology", cap: "47.8B", pe: "178.6", description: "Palantir builds software platforms for data integration, analytics, and artificial intelligence for commercial and government organizations." },
  { ticker: "AMD", name: "Advanced Micro Devices", price: 177.23, change: 1.76, sector: "Technology", cap: "286.4B", pe: "71.2", description: "AMD designs high-performance processors and graphics technology for data centers, personal computers, and gaming." },
  { ticker: "META", name: "Meta Platforms Inc.", price: 515.08, change: 1.63, sector: "Communication Services", cap: "1.31T", pe: "29.4", description: "Meta builds social and communication platforms including Facebook, Instagram, and WhatsApp, and develops virtual and augmented reality technology." },
  { ticker: "JPM", name: "JPMorgan Chase & Co.", price: 198.47, change: 0.81, sector: "Financials", cap: "569.8B", pe: "12.1", description: "JPMorgan Chase provides consumer and commercial banking, investment banking, asset management, and financial services worldwide." },
  { ticker: "JNJ", name: "Johnson & Johnson", price: 152.36, change: -1.12, sector: "Healthcare", cap: "366.7B", pe: "22.4", description: "Johnson & Johnson develops innovative medicines and medical technology for patients and healthcare professionals worldwide." },
];

export type WatchCompany = { ticker: string; name: string; price: string; change: string; signal?: string };
export type Quote = { c: number; dp: number; d: number; o: number; h: number; l: number; pc: number; t: number; fetchedAt?: number; source?: string; feed?: string; warning?: string };
export const money = (value: number) => value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const percent = (value: number) => `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
export function companyStock(ticker: string, name: string): Stock {
  const known = stocks.find(stock => stock.ticker === ticker);
  return { ticker, name, price: 0, change: 0, sector: known?.sector ?? "—", cap: "—", pe: "—", description: known?.description ?? "Quotes, daily history, and company news load automatically. Company fundamentals are not connected yet." };
}
export const initialWatchlist: WatchCompany[] = stocks.slice(0, 5).map(stock => ({ ticker: stock.ticker, name: stock.name, price: "Not loaded", change: "Refresh for price", signal: "Pending" }));

export function readWatchlist(): WatchCompany[] {
  try {
    const raw = localStorage.getItem("market-map-watchlist") ?? localStorage.getItem("trading-ben-watchlist");
    if (!raw) return initialWatchlist;
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return initialWatchlist;
    return data.filter((item): item is WatchCompany => item && typeof item.ticker === "string" && typeof item.name === "string" && /^[A-Z0-9.:-]{1,15}$/.test(item.ticker)).map(item => ({ ...item, price: typeof item.price === "string" ? item.price : "Not loaded", change: typeof item.change === "string" ? item.change : "Refresh for price" }));
  } catch { return initialWatchlist; }
}
