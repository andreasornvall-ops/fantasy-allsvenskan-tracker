import { useEffect, useState } from 'react';

const jsonCache = new Map<string, unknown>();

/** Lazily fetch & memoize a JSON file under BASE_URL (shared in-memory cache). */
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
    fetch(`${import.meta.env.BASE_URL}${relPath}`, { cache: 'no-cache' })
      .then((res) => (res.ok ? (res.json() as Promise<T>) : null))
      .then((json) => {
        if (!active) return;
        if (json) jsonCache.set(cacheKey, json);
        setData(json);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setData(null);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [relPath, cacheKey]);

  return { data, loading };
}
