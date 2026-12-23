interface FetchOptions {
  timeoutMs?: number;
  retries?: number;
  forceFresh?: boolean;
}

/**
 * Resilient JSON fetch with AbortController timeout and automatic retry for flaky mobile networks.
 */
export async function fetchJsonWithRetry<T>(
  url: string,
  { timeoutMs = 10000, retries = 1, forceFresh = false }: FetchOptions = {},
): Promise<T | null> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        cache: forceFresh ? 'reload' : 'no-cache',
        signal: controller.signal,
      });
      if (!res.ok) {
        if (res.status >= 400 && res.status < 500) return null; // Don't retry 404/4xx
        throw new Error(`HTTP ${res.status}`);
      }
      return (await res.json()) as T;
    } catch {
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      }
    } finally {
      window.clearTimeout(timer);
    }
  }
  return null;
}

/**
 * Instant read from Cache Storage API (populated by Service Worker) for <15ms repeat startup.
 */
export async function readCachedJson<T>(url: string): Promise<T | null> {
  try {
    if (typeof window === 'undefined' || !('caches' in window)) return null;
    const match = await window.caches.match(url);
    if (!match || !match.ok) return null;
    return (await match.json()) as T;
  } catch {
    return null;
  }
}
