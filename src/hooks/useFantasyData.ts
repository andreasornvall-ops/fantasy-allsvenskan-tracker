import { useCallback, useEffect, useState } from 'react';
import type {
  FixturesData,
  LatestData,
  ManagerData,
  MilestonesData,
  PriceHistoryData,
  SeasonOption,
  SeasonsIndex,
} from '../types';

const SELECTED_SEASON_KEY = 'fa_tracker_selected_season_v1';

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

async function fetchJsonOrNull<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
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

  const reload = useCallback(() => setNonce((n) => n + 1), []);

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

    (async () => {
      const [index, milestonesRes] = await Promise.all([
        fetchJsonOrNull<SeasonsIndex>(`${base}data/seasons.json`),
        fetchJsonOrNull<MilestonesData>(`${base}data/milestones.json`),
      ]);
      if (!active) return;

      if (milestonesRes && Array.isArray(milestonesRes.seasons)) {
        setMilestones(milestonesRes);
      }

      if (index && Array.isArray(index.seasons) && index.seasons.length > 0) {
        setSeasons((prev) => {
          const same =
            prev.length === index.seasons.length &&
            prev.every((p, i) => p.id === index.seasons[i].id && p.updatedAt === index.seasons[i].updatedAt);
          return same ? prev : index.seasons;
        });
        const saved = readSavedSeason();
        const validSaved = saved && index.seasons.some((s) => s.id === saved) ? saved : null;
        setSelectedSeasonId((prev) => {
          if (prev && index.seasons.some((s) => s.id === prev)) return prev;
          return validSaved || index.defaultSeason || index.seasons[0].id;
        });
      } else {
        // Legacy fallback when seasons.json doesn't exist yet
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

  // 2. Load data for the selected season
  useEffect(() => {
    if (!selectedSeasonId) return;
    let active = true;
    setLoading(true);
    setError(null);

    const base = import.meta.env.BASE_URL;
    const seasonOpt = seasons.find((s) => s.id === selectedSeasonId);

    const latestUrl = `${base}${seasonOpt?.latestPath ?? 'data/latest.json'}`;
    const fixturesUrl = `${base}${seasonOpt?.fixturesPath ?? 'data/fixtures.json'}`;
    const historyUrl = `${base}${seasonOpt?.priceHistoryPath ?? 'data/price-history.json'}`;
    const managerUrl = seasonOpt?.managerPath ? `${base}${seasonOpt.managerPath}` : null;

    (async () => {
      const [latestRes, fixturesRes, historyRes, managerRes] = await Promise.all([
        fetchJsonOrNull<LatestData>(latestUrl),
        fetchJsonOrNull<FixturesData>(fixturesUrl),
        fetchJsonOrNull<PriceHistoryData>(historyUrl),
        managerUrl ? fetchJsonOrNull<ManagerData>(managerUrl) : Promise.resolve(null),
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
        setManager(managerRes);
        setLoading(false);
        return;
      }

      // Fallback to root latest.json or bundled mock-fallback.json
      const fallback = await fetchJsonOrNull<{
        latest: LatestData;
        fixtures: FixturesData;
        priceHistory: PriceHistoryData;
      }>(`${base}data/mock-fallback.json`);

      if (!active) return;

      if (fallback?.latest) {
        setLatest(fallback.latest);
        setFixtures(fallback.fixtures);
        setPriceHistory(fallback.priceHistory);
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
