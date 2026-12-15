"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PAPER_STORAGE_KEY, paperPortfolio, readPaperAccount, type PaperAccount } from "./paper-trading";

export function usePaperAccount() {
  const [account, setAccount] = useState<PaperAccount | null>(null);
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false);
  const current = useRef<PaperAccount | null>(null);
  useEffect(() => {
    const load = () => {
      try { const next = readPaperAccount(localStorage.getItem(PAPER_STORAGE_KEY)); current.current = next; setAccount(next); setMessage(""); }
      catch (issue) { setMessage(issue instanceof Error ? issue.message : "Browser storage is unavailable."); }
      setReady(true);
    };
    const timer = setTimeout(load, 0);
    const changed = (event: StorageEvent) => { if (event.key === PAPER_STORAGE_KEY || event.key === null) load(); };
    window.addEventListener("storage", changed);
    return () => { clearTimeout(timer); window.removeEventListener("storage", changed); };
  }, []);
  const update = useCallback((change: (previous: PaperAccount | null) => PaperAccount) => {
    const next = change(current.current);
    paperPortfolio(next);
    try { localStorage.setItem(PAPER_STORAGE_KEY, JSON.stringify(next)); setMessage(""); }
    catch { setMessage("Browser storage is unavailable. Paper trades are kept for this session only; download a backup before leaving."); }
    current.current = next;
    setAccount(next);
  }, []);
  return { account, ready, message, update };
}
