"use client";

import { FormEvent, useEffect, useState } from "react";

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
    price: "$230.12",
    change: "+1.24%",
    signal: "Positive",
  },
  {
    ticker: "NVDA",
    name: "Nvidia",
    price: "$118.85",
    change: "+2.10%",
    signal: "Positive",
  },
  {
    ticker: "TSLA",
    name: "Tesla",
    price: "$272.41",
    change: "-0.86%",
    signal: "Neutral",
  },
];

export default function Home() {
  const [companies, setCompanies] = useState(startingCompanies);
  const [showForm, setShowForm] = useState(false);
  const [ticker, setTicker] = useState("");
  const [name, setName] = useState("");

  useEffect(() => {
    const savedWatchList = localStorage.getItem("trading-ben-watchlist");
    if(savedWatchList){
      try{
        setCompanies(JSON.parse(savedWatchList));
      } catch {
        localStorage.removeItem("trading-ben-watchlist");
      }
    }
  }, []);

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
        change: "No data",
        signal: "Pending",
      },
    ];

    setCompanies(updatedCompanies);

    localStorage.setItem(
      "trading-ben-watchlist",
      JSON.stringify(updatedCompanies),
    );

    setTicker("");
    setName("");
    setShowForm(false);
  }

  function removeCompany(tickerToRemove: string) {
    const updatedCompanies = companies.filter(
      (company) => company.ticker !== tickerToRemove,
    );

    setCompanies(updatedCompanies);

    localStorage.setItem(
      "trading-ben-watchlist",
      JSON.stringify(updatedCompanies),
    );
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
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-semibold">Your watchlist</h2>

            <button
              onClick={() => setShowForm(!showForm)}
              className="rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-slate-950"
            >
              {showForm ? "Cancel" : "Add company"}
            </button>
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

          <p className="mt-4 text-sm text-amber-400">
            Demonstration data — not live market prices.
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
                    type = "button"
                    onClick = {() => removeCompany(company.ticker)}
                    className = "text-sm text-slate-500 hover:text-red-400"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <p className="mt-8 text-2xl font-semibold">{company.price}</p>
                <p className="mt-1 text-sm text-slate-400">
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