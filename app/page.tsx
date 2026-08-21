export default function Home() {
  return (
    <main className="min-h-screen bg-slate-950 p-8 text-white">
      <div className="mx-auto max-w-6xl">
        <p className="mb-3 text-sm font-semibold uppercase tracking-widest text-emerald-400">
          Private trading research
        </p>

        <h1 className="text-4xl font-bold">TradingBen</h1>

        <p className="mt-4 max-w-2xl text-slate-400">
          Track selected companies, analyse market trends and test investment
          signals without risking real money.
        </p>

        <section className="mt-10 rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <h2 className="text-xl font-semibold">Your watchlist</h2>
          <p className="mt-2 text-slate-400">
            Your selected companies will appear here.
          </p>
        </section>
      </div>
    </main>
  );
}