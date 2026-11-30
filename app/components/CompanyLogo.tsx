"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { createAsyncCache } from "../lib/async-cache";
import { normalizeLogoTicker, profileLogoUrl, publicLogoUrl } from "../lib/company-logo";

const logoLookups = createAsyncCache<string | null>(60 * 60 * 1000, { maxEntries: 500 });
async function findProfileLogo(ticker: string) {
  try {
    return await logoLookups.get(ticker, async () => {
      const response = await fetch(`/api/company-logo?ticker=${encodeURIComponent(ticker)}`, { signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error("Logo lookup unavailable");
      return profileLogoUrl(await response.json());
    });
  } catch { return null; }
}

export default function CompanyLogo({ ticker, large = false }: { ticker: string; large?: boolean }) {
  const normalized = normalizeLogoTicker(ticker);
  return <LogoImage key={normalized ?? ticker} ticker={normalized ?? ticker} valid={!!normalized} large={large}/>;
}

function LogoImage({ ticker, large, valid }: { ticker: string; large: boolean; valid: boolean }) {
  const [src, setSrc] = useState(() => valid ? logoLookups.peek(ticker) ?? publicLogoUrl(ticker) : null);
  const [loaded, setLoaded] = useState(false);
  const resolved = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  async function handleError() {
    setLoaded(false);
    if (resolved.current || !valid) { setSrc(null); return; }
    resolved.current = true;
    const alternate = await findProfileLogo(ticker);
    if (mounted.current) setSrc(alternate && alternate !== src ? alternate : null);
  }

  return <span className={`company-logo logo-${ticker.toLowerCase()} ${large ? "large" : ""} ${loaded ? "has-company-image" : ""}`} aria-hidden="true">
    <BuiltInLogo ticker={ticker}/>
    {src && <Image className={`company-logo-image ${loaded ? "is-loaded" : ""}`} src={src} alt="" width={large ? 54 : 28} height={large ? 54 : 28} unoptimized loading={large ? "eager" : "lazy"} referrerPolicy="no-referrer" draggable={false} onLoad={() => setLoaded(true)} onError={() => { void handleError(); }}/>}
  </span>;
}

function BuiltInLogo({ ticker }: { ticker: string }) {
  return <span className="company-logo-fallback">
    {ticker === "AAPL" ? <svg viewBox="0 0 32 36" fill="currentColor"><path d="M23 19c0-4 3-6 3-6-2-3-5-3-6-3-3 0-4 2-6 2s-3-2-6-1C3 12 1 16 2 22c1 5 4 11 7 11 2 0 3-1 5-1s3 1 5 1c3 0 6-5 7-8-1 0-3-2-3-6ZM20 2c0 3-2 6-5 7-1-3 1-6 5-7Z"/></svg> : ticker === "MSFT" ? <span className="microsoft-mark"><i/><i/><i/><i/></span> : ticker === "NVDA" ? <svg viewBox="0 0 32 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M2 12S13-2 29 12C16 26 7 18 7 12c0-5 13-7 15 0-4 6-10 3-10 0s6-3 6 0M29 5v15"/></svg> : ticker === "TSLA" ? <span className="tesla-mark">T</span> : ticker === "AMZN" ? <span className="amazon-mark">a<span>⌣</span></span> : ticker === "META" ? <span className="meta-mark">∞</span> : ticker === "AMD" ? <span className="amd-mark">↗</span> : ticker.slice(0, 2)}
  </span>;
}
