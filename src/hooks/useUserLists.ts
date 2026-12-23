import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CustomMetricsState, ManagerPick, Player, SquadEntry } from '../types';

const LEGACY_SQUAD_KEY = 'fa_tracker_squad_v1';
const LEGACY_WATCHLIST_KEY = 'fa_tracker_watchlist_v1';
const LEGACY_CUSTOM_METRICS_KEY = 'fa_tracker_custom_metrics_v1';

function keyFor(base: string, seasonId: string): string {
  return seasonId ? `${base}:${seasonId}` : base;
}

function sanitizeSquad(raw: unknown): SquadEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (x): x is SquadEntry =>
        Boolean(x) &&
        typeof x === 'object' &&
        typeof (x as SquadEntry).playerId === 'number' &&
        Number.isFinite((x as SquadEntry).playerId),
    )
    .map((x) => ({
      playerId: x.playerId,
      role: x.role === 'bench' ? 'bench' : 'starter',
      ...(typeof x.purchaseCost === 'number' && Number.isFinite(x.purchaseCost)
        ? { purchaseCost: x.purchaseCost }
        : {}),
    }));
}

function sanitizeWatchlist(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(new Set(raw.filter((x): x is number => typeof x === 'number' && Number.isFinite(x))));
}

function readStorage<T>(key: string, legacyKey: string | null, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
    if (legacyKey) {
      const legacy = localStorage.getItem(legacyKey);
      if (legacy) return JSON.parse(legacy) as T;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function useUserLists(seasonId: string) {
  const effectiveSeason = seasonId || 'default';
  const squadKey = keyFor(LEGACY_SQUAD_KEY, effectiveSeason);
  const watchlistKey = keyFor(LEGACY_WATCHLIST_KEY, effectiveSeason);
  const metricsKey = keyFor(LEGACY_CUSTOM_METRICS_KEY, effectiveSeason);
  const useLegacy = effectiveSeason !== 'demo-2027';

  const activeSeasonRef = useRef<string>(effectiveSeason);

  const [squad, setSquad] = useState<SquadEntry[]>(() =>
    sanitizeSquad(readStorage<unknown>(squadKey, useLegacy ? LEGACY_SQUAD_KEY : null, [])),
  );
  const [watchlist, setWatchlist] = useState<number[]>(() =>
    sanitizeWatchlist(
      readStorage<unknown>(watchlistKey, useLegacy ? LEGACY_WATCHLIST_KEY : null, []),
    ),
  );
  const [customMetrics, setCustomMetrics] = useState<CustomMetricsState | null>(() =>
    readStorage<CustomMetricsState | null>(
      metricsKey,
      useLegacy ? LEGACY_CUSTOM_METRICS_KEY : null,
      null,
    ),
  );

  // Reload lists cleanly whenever the selected season changes without overwriting target storage
  useEffect(() => {
    if (activeSeasonRef.current === effectiveSeason) return;
    activeSeasonRef.current = effectiveSeason;
    setSquad(sanitizeSquad(readStorage<unknown>(squadKey, useLegacy ? LEGACY_SQUAD_KEY : null, [])));
    setWatchlist(
      sanitizeWatchlist(
        readStorage<unknown>(watchlistKey, useLegacy ? LEGACY_WATCHLIST_KEY : null, []),
      ),
    );
    setCustomMetrics(
      readStorage<CustomMetricsState | null>(
        metricsKey,
        useLegacy ? LEGACY_CUSTOM_METRICS_KEY : null,
        null,
      ),
    );
  }, [effectiveSeason, squadKey, watchlistKey, metricsKey, useLegacy]);

  const persistSquad = useCallback(
    (next: SquadEntry[]) => {
      try {
        localStorage.setItem(squadKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
    },
    [squadKey],
  );

  const persistWatchlist = useCallback(
    (next: number[]) => {
      try {
        localStorage.setItem(watchlistKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
    },
    [watchlistKey],
  );

  const updateCustomMetrics = useCallback(
    (next: CustomMetricsState | null) => {
      setCustomMetrics(next);
      try {
        if (next) {
          localStorage.setItem(metricsKey, JSON.stringify(next));
        } else {
          localStorage.removeItem(metricsKey);
        }
      } catch {
        // Ignore storage quota errors
      }
    },
    [metricsKey],
  );

  const squadIds = useMemo(() => new Set(squad.map((s) => s.playerId)), [squad]);
  const watchlistIds = useMemo(() => new Set(watchlist), [watchlist]);
  const trackedIds = useMemo(() => {
    const set = new Set<number>();
    squad.forEach((s) => set.add(s.playerId));
    watchlist.forEach((id) => set.add(id));
    return set;
  }, [squad, watchlist]);

  const toggleSquad = useCallback(
    (playerId: number) => {
      setSquad((prev) => {
        const exists = prev.some((e) => e.playerId === playerId);
        const next: SquadEntry[] = exists
          ? prev.filter((e) => e.playerId !== playerId)
          : [
              ...prev,
              {
                playerId,
                role: prev.filter((e) => e.role === 'starter').length < 11 ? 'starter' : 'bench',
              },
            ];
        persistSquad(next);
        return next;
      });
      setWatchlist((prev) => {
        const next = prev.filter((id) => id !== playerId);
        persistWatchlist(next);
        return next;
      });
    },
    [persistSquad, persistWatchlist],
  );

  const toggleWatchlist = useCallback(
    (playerId: number) => {
      setWatchlist((prev) => {
        const next = prev.includes(playerId)
          ? prev.filter((id) => id !== playerId)
          : [...prev, playerId];
        persistWatchlist(next);
        return next;
      });
    },
    [persistWatchlist],
  );

  const toggleBench = useCallback(
    (playerId: number) => {
      setSquad((prev) => {
        const next: SquadEntry[] = prev.map((e) =>
          e.playerId === playerId
            ? { ...e, role: e.role === 'starter' ? 'bench' : 'starter' }
            : e,
        );
        persistSquad(next);
        return next;
      });
    },
    [persistSquad],
  );

  const moveWatchlistToSquad = useCallback(
    (playerId: number) => {
      setWatchlist((prev) => {
        const next = prev.filter((id) => id !== playerId);
        persistWatchlist(next);
        return next;
      });
      setSquad((prev) => {
        if (prev.some((e) => e.playerId === playerId)) return prev;
        const starterCount = prev.filter((e) => e.role === 'starter').length;
        const next: SquadEntry[] = [
          ...prev,
          { playerId, role: starterCount < 11 ? 'starter' : 'bench' },
        ];
        persistSquad(next);
        return next;
      });
    },
    [persistSquad, persistWatchlist],
  );

  const seedSampleSquad = useCallback(
    (players: Player[]) => {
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

      const nextSquad = [...starters, ...bench];
      const selectedIds = new Set(nextSquad.map((e) => e.playerId));
      const nextWatch = players
        .filter((p) => !selectedIds.has(p.id))
        .sort((a, b) => Math.abs(b.momentumScore) - Math.abs(a.momentumScore))
        .slice(0, 5)
        .map((p) => p.id);

      setSquad(nextSquad);
      setWatchlist(nextWatch);
      persistSquad(nextSquad);
      persistWatchlist(nextWatch);
    },
    [persistSquad, persistWatchlist],
  );

  const updatePurchaseCost = useCallback(
    (playerId: number, purchaseCost: number) => {
      const clamped = Math.max(35, Math.min(150, Math.round(purchaseCost)));
      setSquad((prev) => {
        const next: SquadEntry[] = prev.map((e) =>
          e.playerId === playerId ? { ...e, purchaseCost: clamped } : e,
        );
        persistSquad(next);
        return next;
      });
    },
    [persistSquad],
  );

  const syncSquadFromPicks = useCallback(
    (picks: ManagerPick[]) => {
      if (!picks || picks.length === 0) return;
      setSquad((prev) => {
        const prevCostById = new Map(
          prev.filter((e) => e.purchaseCost !== undefined).map((e) => [e.playerId, e.purchaseCost]),
        );
        const nextSquad: SquadEntry[] = picks.map((p) => ({
          playerId: p.playerId,
          role: p.role,
          ...(prevCostById.has(p.playerId) ? { purchaseCost: prevCostById.get(p.playerId) } : {}),
        }));
        persistSquad(nextSquad);
        return nextSquad;
      });
    },
    [persistSquad],
  );

  const clearSquadAndWatchlist = useCallback(() => {
    setSquad([]);
    setWatchlist([]);
    persistSquad([]);
    persistWatchlist([]);
  }, [persistSquad, persistWatchlist]);

  return {
    squad,
    watchlist,
    squadIds,
    watchlistIds,
    trackedIds,
    customMetrics,
    setCustomMetrics: updateCustomMetrics,
    toggleSquad,
    toggleWatchlist,
    toggleBench,
    moveWatchlistToSquad,
    seedSampleSquad,
    syncSquadFromPicks,
    updatePurchaseCost,
    clearSquadAndWatchlist,
  };
}
