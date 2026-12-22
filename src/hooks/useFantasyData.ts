import { useCallback, useEffect, useState } from 'react';
import type { FixturesData, LatestData, PriceHistoryData } from '../types';

interface FantasyDataState {
  latest: LatestData | null;
  fixtures: FixturesData | null;
  priceHistory: PriceHistoryData | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

async function fetchJsonOrNull<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export function useFantasyData(): FantasyDataState {
  const [latest, setLatest] = useState<LatestData | null>(null);
  const [fixtures, setFixtures] = useState<FixturesData | null>(null);
  const [priceHistory, setPriceHistory] = useState<PriceHistoryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const base = `${import.meta.env.BASE_URL}data/`;

    (async () => {
      const [latestRes, fixturesRes, historyRes] = await Promise.all([
        fetchJsonOrNull<LatestData>(`${base}latest.json`),
        fetchJsonOrNull<FixturesData>(`${base}fixtures.json`),
        fetchJsonOrNull<PriceHistoryData>(`${base}price-history.json`),
      ]);

      if (!active) return;

      if (latestRes && Array.isArray(latestRes.players) && latestRes.players.length > 0) {
        setLatest(latestRes);
        setFixtures(
          fixturesRes ?? {
            updatedAt: latestRes.meta.updatedAt,
            source: latestRes.meta.source,
            fixtures: [],
          },
        );
        setPriceHistory(
          historyRes ?? {
            updatedAt: latestRes.meta.updatedAt,
            source: latestRes.meta.source,
            entries: [],
          },
        );
        setLoading(false);
        return;
      }

      // Ultimate fallback to bundled mock-fallback.json
      const fallback = await fetchJsonOrNull<{
        latest: LatestData;
        fixtures: FixturesData;
        priceHistory: PriceHistoryData;
      }>(`${base}mock-fallback.json`);

      if (!active) return;

      if (fallback?.latest) {
        setLatest(fallback.latest);
        setFixtures(fallback.fixtures);
        setPriceHistory(fallback.priceHistory);
      } else {
        setError('Kunde inte läsa in spelardata. Kontrollera att datapipelinen har körts.');
      }
      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, [nonce]);

  return { latest, fixtures, priceHistory, loading, error, reload };
}
