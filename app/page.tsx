"use client";

import { useEffect, useState, type FormEvent } from "react";

type Company = {
  ticker: string;
  name: string;
  price: string;
  change: string;
  signal: string;
};

const startingCompanies: Company[] = [
  {
    ticker: "AAPL",
    name: "Apple",
    price: "Not loaded",
    change: "Refresh for price",
    signal: "Pending",
  },
  {
    ticker: "NVDA",
    name: "Nvidia",
    price: "Not loaded",
    change: "Refresh for price",
    signal: "Pending",
  },
  {
    ticker: "TSLA",
    name: "Tesla",
    price: "Not loaded",
    change: "Refresh for price",
    signal: "Pending",
  },
];

export default function Home() {
  const [companies, setCompanies] = useState<Company[]>(startingCompanies);
  const [showForm, setShowForm] = useState(false);
  const [ticker, setTicker] = useState("");
  const [name, setName] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    const savedWatchlist = localStorage.getItem("trading-ben-watchlist");

    if (savedWatchlist) {
      try {
        setCompanies(JSON.parse(savedWatchlist) as Company[]);
      } catch {
        localStorage.removeItem("trading-ben-watchlist");
      }
    }
  }, []);

  function saveCompanies(updatedCompanies: Company[]) {
    setCompanies(updatedCompanies);

    localStorage.setItem(
      "trading-ben-watchlist",
      JSON.stringify(updatedCompanies),
    );
  }

  function addCompany(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const cleanTicker = ticker.trim().toUpperCase();
    const cleanName = name.trim();

    if (!cleanTicker || !cleanName) return;

    const alreadyExists = companies.some(
      (company) => company.ticker === cleanTicker,
    );

    if (alreadyExists) {
      alert(`${cleanTicker} is already on your watchlist.`);
      return;
    }

    const updatedCompanies = [
      ...companies,
      {
        ticker: cleanTicker,
        name: cleanName,
        price: "Not loaded",
        change: "Refresh for price",
        signal: "Pending",
      },
    ];

    saveCompanies(updatedCompanies);
    setTicker("");
    setName("");
    setShowForm(false);
  }

  async function refreshPrices() {
    setIsRefreshing(true);

    try {
      const updatedCompanies = await Promise.all(
        companies.map(async (company) => {
          try {
            const response = await fetch(
              `/api/quote?ticker=${encodeURIComponent(company.ticker)}`,
            );

            if (!response.ok) return company;

            const quote: { c?: number; dp?: number } = await response.json();

            if (typeof quote.c !== "number" || quote.c <= 0) {
              return {
                ...company,
                price: "Unavailable",
                change: "No market data",
              };
            }

            const percentageChange = quote.dp ?? 0;

            return {
              ...company,
              price: `$${quote.c.toFixed(2)}`,
              change: `${
                percentageChange >= 0 ? "+" : ""
              }${percentageChange.toFixed(2)}%`,
            };
          } catch {
            return company;
          }
        }),
      );

      saveCompanies(updatedCompanies);
    } finally {
      setIsRefreshing(false);
    }
  }

  function removeCompany(tickerToRemove: string) {
    const updatedCompanies = companies.filter(
      (company) => company.ticker !== tickerToRemove,
    );

    saveCompanies(updatedCompanies);
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-white">
      <div className="mx-auto max-w-6xl">
        <p className="text-sm font-semibold uppercase tracking-widest text-emerald-400">
          Private trading research
        </p>

        <h1 className="mt-3 text-4xl font-bold">TradingBen</h1>

        <p className="mt-4 text-slate-400">
          Track companies, analyse market trends and test investment signals.
        </p>

        <section className="mt-10">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-2xl font-semibold">Your watchlist</h2>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={refreshPrices}
                disabled={isRefreshing || companies.length === 0}
                className="rounded-lg border border-slate-700 px-4 py-2 font-semibold hover:border-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isRefreshing ? "Refreshing..." : "Refresh prices"}
              </button>

              <button
                type="button"
                onClick={() => setShowForm(!showForm)}
                className="rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-slate-950"
              >
                {showForm ? "Cancel" : "Add company"}
              </button>
            </div>
          </div>

          {showForm && (
            <form
              onSubmit={addCompany}
              className="mt-6 grid gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-6 md:grid-cols-3"
            >
              <input
                value={ticker}
                onChange={(event) => setTicker(event.target.value)}
                placeholder="Ticker, e.g. MSFT"
                className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-emerald-500"
              />

              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Company name"
                className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-emerald-500"
              />

              <button className="rounded-lg bg-emerald-500 px-4 py-3 font-semibold text-slate-950">
                Save company
              </button>
            </form>
          )}

          <p className="mt-4 text-sm text-slate-400">
            Prices are retrieved from Finnhub. Signals are placeholders for now.
          </p>

          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {companies.map((company) => (
              <article
                key={company.ticker}
                className="rounded-2xl border border-slate-800 bg-slate-900 p-6"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xl font-bold">{company.ticker}</p>
                    <p className="text-sm text-slate-400">{company.name}</p>
                  </div>

                  <div className="flex flex-col items-end gap-3">
                    <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-sm text-emerald-400">
                      {company.signal}
                    </span>

                    <button
                      type="button"
                      onClick={() => removeCompany(company.ticker)}
                      className="text-sm text-slate-500 hover:text-red-400"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <p className="mt-8 text-2xl font-semibold">{company.price}</p>

                <p
                  className={`mt-1 text-sm ${
                    company.change.startsWith("+")
                      ? "text-emerald-400"
                      : company.change.startsWith("-")
                        ? "text-red-400"
                        : "text-slate-400"
                  }`}
                >
                  {company.change}
                </p>
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}