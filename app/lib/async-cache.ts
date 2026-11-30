export function createAsyncCache<T>(ttlMs: number, { now = Date.now, maxEntries = 100 }: { now?: () => number; maxEntries?: number } = {}) {
  const entries = new Map<string, { value: T; expiresAt: number }>();
  const pending = new Map<string, Promise<T>>();
  function peek(key: string): T | undefined {
    const entry = entries.get(key);
    if (entry && entry.expiresAt > now()) return entry.value;
    entries.delete(key);
    return undefined;
  }
  return {
    peek,
    async get(key: string, load: () => Promise<T>, force = false): Promise<T> {
      const value = peek(key);
      if (!force && value !== undefined) return value;
      const existing = pending.get(key);
      if (existing) return existing;
      const task = Promise.resolve().then(load).then(result => {
        if (entries.size >= maxEntries) entries.delete(entries.keys().next().value!);
        entries.set(key, { value: result, expiresAt: now() + ttlMs });
        return result;
      });
      pending.set(key, task);
      try { return await task; } finally { pending.delete(key); }
    },
  };
}
