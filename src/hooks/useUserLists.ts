import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CustomMetricsState, Player, SquadEntry } from '../types';

const SQUAD_KEY = 'fa_tracker_squad_v1';
const WATCHLIST_KEY = 'fa_tracker_watchlist_v1';
const CUSTOM_METRICS_KEY = 'fa_tracker_custom_metrics_v1';

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useUserLists() {
  const [squad, setSquad] = useState<SquadEntry[]>(() => readStorage<SquadEntry[]>(SQUAD_KEY, []));
  const [watchlist, setWatchlist] = useState<number[]>(() => readStorage<number[]>(WATCHLIST_KEY, []));
  const [customMetrics, setCustomMetrics] = useState<CustomMetricsState | null>(() =>
    readStorage<CustomMetricsState | null>(CUSTOM_METRICS_KEY, null),
  );

  useEffect(() => {
    try {
      localStorage.setItem(SQUAD_KEY, JSON.stringify(squad));
    } catch {
      // Ignore storage quota errors
    }
  }, [squad]);

  useEffect(() => {
    try {
      localStorage.setItem(WATCHLIST_KEY, JSON.stringify(watchlist));
    } catch {
      // Ignore storage quota errors
    }
  }, [watchlist]);

  useEffect(() => {
    try {
      if (customMetrics) {
        localStorage.setItem(CUSTOM_METRICS_KEY, JSON.stringify(customMetrics));
      } else {
        localStorage.removeItem(CUSTOM_METRICS_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [customMetrics]);

  const squadIds = useMemo(() => new Set(squad.map((s) => s.playerId)), [squad]);
  const watchlistIds = useMemo(() => new Set(watchlist), [watchlist]);
  const trackedIds = useMemo(() => {
    const set = new Set<number>();
    squad.forEach((s) => set.add(s.playerId));
    watchlist.forEach((id) => set.add(id));
    return set;
  }, [squad, watchlist]);

  const toggleSquad = useCallback((playerId: number) => {
    setSquad((prev) => {
      const exists = prev.some((e) => e.playerId === playerId);
      if (exists) {
        return prev.filter((e) => e.playerId !== playerId);
      }
      const starterCount = prev.filter((e) => e.role === 'starter').length;
      const role: 'starter' | 'bench' = starterCount < 11 ? 'starter' : 'bench';
      return [...prev, { playerId, role }];
    });
    // If added to squad, remove from watchlist to avoid duplication
    setWatchlist((prev) => prev.filter((id) => id !== playerId));
  }, []);

  const toggleWatchlist = useCallback((playerId: number) => {
    setWatchlist((prev) =>
      prev.includes(playerId) ? prev.filter((id) => id !== playerId) : [...prev, playerId],
    );
  }, []);

  const toggleBench = useCallback((playerId: number) => {
    setSquad((prev) =>
      prev.map((e) =>
        e.playerId === playerId
          ? { ...e, role: e.role === 'starter' ? 'bench' : 'starter' }
          : e,
      ),
    );
  }, []);

  const moveWatchlistToSquad = useCallback((playerId: number) => {
    setWatchlist((prev) => prev.filter((id) => id !== playerId));
    setSquad((prev) => {
      if (prev.some((e) => e.playerId === playerId)) return prev;
      const starterCount = prev.filter((e) => e.role === 'starter').length;
      return [...prev, { playerId, role: starterCount < 11 ? 'starter' : 'bench' }];
    });
  }, []);

  const seedSampleSquad = useCallback((players: Player[]) => {
    if (players.length === 0) return;
    const byPos = (pos: number, count: number) =>
      players
        .filter((p) => p.position === pos)
        .sort((a, b) => b.totalPoints - a.totalPoints)
        .slice(0, count);

    const gks = byPos(1, 2);
    const defs = byPos(2, 5);
    const mids = byPos(3, 5);
    const fwds = byPos(4, 3);

    const starters: SquadEntry[] = [
      ...gks.slice(0, 1),
      ...defs.slice(0, 3),
      ...mids.slice(0, 4),
      ...fwds.slice(0, 3),
    ].map((p) => ({ playerId: p.id, role: 'starter' }));

    const bench: SquadEntry[] = [
      ...gks.slice(1, 2),
      ...defs.slice(3, 5),
      ...mids.slice(4, 5),
    ].map((p) => ({ playerId: p.id, role: 'bench' }));

    const selectedIds = new Set([...starters, ...bench].map((e) => e.playerId));
    const watch = players
      .filter((p) => !selectedIds.has(p.id))
      .sort((a, b) => Math.abs(b.momentumScore) - Math.abs(a.momentumScore))
      .slice(0, 5)
      .map((p) => p.id);

    setSquad([...starters, ...bench]);
    setWatchlist(watch);
  }, []);

  const clearSquadAndWatchlist = useCallback(() => {
    setSquad([]);
    setWatchlist([]);
  }, []);

  return {
    squad,
    watchlist,
    squadIds,
    watchlistIds,
    trackedIds,
    customMetrics,
    setCustomMetrics,
    toggleSquad,
    toggleWatchlist,
    toggleBench,
    moveWatchlistToSquad,
    seedSampleSquad,
    clearSquadAndWatchlist,
  };
}
