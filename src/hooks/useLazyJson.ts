import { useEffect, useState } from 'react';
import { fetchJsonWithRetry } from '../utils/safeFetch';

const jsonCache = new Map<string, unknown>();
const inFlight = new Map<string, Promise<unknown>>();

/**
 * Lazily fetch & memoize a JSON file under BASE_URL with in-flight request deduplication
 * and resilient timeout/retry for mobile networks.
 */
export function useLazyJson<T>(
  relPath?: string | null,
  versionKey?: string,
): { data: T | null; loading: boolean } {
  const cacheKey = relPath ? `${relPath}::${versionKey ?? ''}` : '';
  const [data, setData] = useState<T | null>(() =>
    cacheKey ? ((jsonCache.get(cacheKey) as T | undefined) ?? null) : null,
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!relPath) {
      setData(null);
      setLoading(false);
      return;
    }
    const cached = jsonCache.get(cacheKey) as T | undefined;
    if (cached) {
      setData(cached);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    const url = `${import.meta.env.BASE_URL}${relPath}`;

    let promise = inFlight.get(cacheKey) as Promise<T | null> | undefined;
    if (!promise) {
      promise = fetchJsonWithRetry<T>(url, { timeoutMs: 10000, retries: 1 }).finally(() => {
        inFlight.delete(cacheKey);
      });
      inFlight.set(cacheKey, promise);
    }

    promise.then((json) => {
      if (!active) return;
      if (json) jsonCache.set(cacheKey, json);
      setData(json);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [relPath, cacheKey]);

  return { data, loading };
}
