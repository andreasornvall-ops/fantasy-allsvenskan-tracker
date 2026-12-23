import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  FixturesData,
  LatestData,
  ManagerData,
  MilestonesData,
  PriceHistoryData,
  SeasonOption,
  SeasonsIndex,
} from '../types';
import { fetchJsonWithRetry, readCachedJson } from '../utils/safeFetch';

const SELECTED_SEASON_KEY = 'fa_tracker_selected_season_v1';

interface SeasonBundle {
  latest: LatestData;
  fixtures: FixturesData;
  priceHistory: PriceHistoryData;
  manager: ManagerData | null;
}

interface FantasyDataState {
  seasons: SeasonOption[];
  selectedSeasonId: string;
  onSelectSeason: (seasonId: string) => void;
  latest: LatestData | null;
  fixtures: FixturesData | null;
  priceHistory: PriceHistoryData | null;
  manager: ManagerData | null;
  milestones: MilestonesData | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

async function fetchJsonOrNull<T>(url: string, forceFresh = false): Promise<T | null> {
  return fetchJsonWithRetry<T>(url, { timeoutMs: 10000, retries: 1, forceFresh });
}

function readSavedSeason(): string | null {
  try {
    return localStorage.getItem(SELECTED_SEASON_KEY);
  } catch {
    return null;
  }
}

export function useFantasyData(): FantasyDataState {
  const [seasons, setSeasons] = useState<SeasonOption[]>([]);
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>('');
  const [latest, setLatest] = useState<LatestData | null>(null);
  const [fixtures, setFixtures] = useState<FixturesData | null>(null);
  const [priceHistory, setPriceHistory] = useState<PriceHistoryData | null>(null);
  const [manager, setManager] = useState<ManagerData | null>(null);
  const [milestones, setMilestones] = useState<MilestonesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  // In-memory cache per season so switching back & forth is instant (cleared on manual reload)
  const cacheRef = useRef<Map<string, SeasonBundle>>(new Map());

  const reload = useCallback(() => {
    cacheRef.current.clear();
    setNonce((n) => n + 1);
  }, []);

  const onSelectSeason = useCallback((seasonId: string) => {
    setSelectedSeasonId(seasonId);
    try {
      localStorage.setItem(SELECTED_SEASON_KEY, seasonId);
    } catch {
      // Ignore storage errors
    }
  }, []);

  // 1. Load available seasons index and career milestones
  useEffect(() => {
    let active = true;
    const base = import.meta.env.BASE_URL;
    const forceFresh = nonce > 0;

    (async () => {
      const [index, milestonesRes] = await Promise.all([
        fetchJsonOrNull<SeasonsIndex>(`${base}data/seasons.json`, forceFresh),
        fetchJsonOrNull<MilestonesData>(`${base}data/milestones.json`, forceFresh),
      ]);
      if (!active) return;

      if (milestonesRes && Array.isArray(milestonesRes.seasons)) {
        setMilestones(milestonesRes);
      }

      if (index && Array.isArray(index.seasons) && index.seasons.length > 0) {
        setSeasons((prev) => {
          const same =
            prev.length === index.seasons.length &&
            prev.every(
              (p, i) =>
                p.id === index.seasons[i].id && p.updatedAt === index.seasons[i].updatedAt,
            );
          return same ? prev : index.seasons;
        });
        const saved = readSavedSeason();
        const validSaved = saved && index.seasons.some((s) => s.id === saved) ? saved : null;
        setSelectedSeasonId((prev) => {
          if (prev && index.seasons.some((s) => s.id === prev)) return prev;
          return validSaved || index.defaultSeason || index.seasons[0].id;
        });
      } else {
        const fallbackOption: SeasonOption = {
          id: 'default',
          label: 'Aktuell säsong',
          source: 'live',
          status: 'ok',
          updatedAt: new Date().toISOString(),
          currentEvent: null,
          nextEvent: null,
          totalPlayers: 0,
          latestPath: 'data/latest.json',
          fixturesPath: 'data/fixtures.json',
          priceHistoryPath: 'data/price-history.json',
        };
        setSeasons([fallbackOption]);
        setSelectedSeasonId('default');
      }
    })();

    return () => {
      active = false;
    };
  }, [nonce]);

  // 2. Load data for the selected season (instant from cache if already loaded)
  useEffect(() => {
    if (!selectedSeasonId) return;

    const cached = cacheRef.current.get(selectedSeasonId);
    if (cached) {
      setLatest(cached.latest);
      setFixtures(cached.fixtures);
      setPriceHistory(cached.priceHistory);
      setManager(cached.manager);
      setError(null);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    const base = import.meta.env.BASE_URL;
    const seasonOpt = seasons.find((s) => s.id === selectedSeasonId);
    const forceFresh = nonce > 0;

    const latestUrl = `${base}${seasonOpt?.latestPath ?? 'data/latest.json'}`;
    const fixturesUrl = `${base}${seasonOpt?.fixturesPath ?? 'data/fixtures.json'}`;
    const historyUrl = `${base}${seasonOpt?.priceHistoryPath ?? 'data/price-history.json'}`;
    const managerUrl = seasonOpt?.managerPath ? `${base}${seasonOpt.managerPath}` : null;

    (async () => {
      // Instant stale-while-revalidate hydration from SW Cache Storage on initial load
      if (!forceFresh) {
        const [cLatest, cFixtures, cHistory, cManager] = await Promise.all([
          readCachedJson<LatestData>(latestUrl),
          readCachedJson<FixturesData>(fixturesUrl),
          readCachedJson<PriceHistoryData>(historyUrl),
          managerUrl ? readCachedJson<ManagerData>(managerUrl) : Promise.resolve(null),
        ]);
        if (active && cLatest && Array.isArray(cLatest.players) && cLatest.players.length > 0) {
          setLatest(cLatest);
          if (cFixtures) setFixtures(cFixtures);
          if (cHistory) setPriceHistory(cHistory);
          if (cManager) setManager(cManager);
          setLoading(false);
        }
      }

      const [latestRes, fixturesRes, historyRes, managerRes] = await Promise.all([
        fetchJsonOrNull<LatestData>(latestUrl, forceFresh),
        fetchJsonOrNull<FixturesData>(fixturesUrl, forceFresh),
        fetchJsonOrNull<PriceHistoryData>(historyUrl, forceFresh),
        managerUrl ? fetchJsonOrNull<ManagerData>(managerUrl, forceFresh) : Promise.resolve(null),
      ]);

      if (!active) return;

      if (latestRes && Array.isArray(latestRes.players) && latestRes.players.length > 0) {
        const bundle: SeasonBundle = {
          latest: latestRes,
          fixtures: fixturesRes ?? {
            updatedAt: latestRes.meta.updatedAt,
            source: latestRes.meta.source,
            fixtures: [],
          },
          priceHistory: historyRes ?? {
            updatedAt: latestRes.meta.updatedAt,
            source: latestRes.meta.source,
            entries: [],
          },
          manager: managerRes,
        };
        cacheRef.current.set(selectedSeasonId, bundle);
        setLatest(bundle.latest);
        setFixtures(bundle.fixtures);
        setPriceHistory(bundle.priceHistory);
        setManager(bundle.manager);
        setLoading(false);
        return;
      }

      const fallback = await fetchJsonOrNull<{
        latest: LatestData;
        fixtures: FixturesData;
        priceHistory: PriceHistoryData;
      }>(`${base}data/mock-fallback.json`, forceFresh);

      if (!active) return;

      if (fallback?.latest) {
        const bundle: SeasonBundle = {
          latest: fallback.latest,
          fixtures: fallback.fixtures,
          priceHistory: fallback.priceHistory,
          manager: null,
        };
        cacheRef.current.set(selectedSeasonId, bundle);
        setLatest(bundle.latest);
        setFixtures(bundle.fixtures);
        setPriceHistory(bundle.priceHistory);
        setManager(null);
      } else {
        setError('Kunde inte läsa in spelardata för vald säsong.');
      }
      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, [selectedSeasonId, seasons, nonce]);

  return {
    seasons,
    selectedSeasonId,
    onSelectSeason,
    latest,
    fixtures,
    priceHistory,
    manager,
    milestones,
    loading,
    error,
    reload,
  };
}
