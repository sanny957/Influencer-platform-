interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

const DEFAULT_TTL_MS = 15_000;
const entries = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<unknown>>();

export function getCached<T>(key: string): T | undefined {
  const hit = entries.get(key);
  if (!hit) return undefined;
  if (Date.now() > hit.expiresAt) {
    entries.delete(key);
    return undefined;
  }
  return hit.value as T;
}

export async function fetchCached<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlMs = DEFAULT_TTL_MS,
): Promise<T> {
  const cached = getCached<T>(key);
  if (cached !== undefined) return cached;

  const existing = inFlight.get(key);
  if (existing) return existing as Promise<T>;

  const promise = fetcher()
    .then((value) => {
      entries.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, promise);
  return promise;
}

export function invalidateCache(...prefixes: string[]): void {
  for (const key of entries.keys()) {
    if (prefixes.some((p) => key.startsWith(p))) entries.delete(key);
  }
}

export function clearCache(): void {
  entries.clear();
  inFlight.clear();
}
