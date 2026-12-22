import { Suspense, lazy, useMemo, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import type { TabId } from './types';
import { useFantasyData } from './hooks/useFantasyData';
import { useUserLists } from './hooks/useUserLists';
import { Layout } from './components/Layout';
import { PriceMovementsView } from './views/PriceMovementsView';

// Code-split secondary views so initial mobile bundle loads faster
const FormStatsView = lazy(() =>
  import('./views/FormStatsView').then((m) => ({ default: m.FormStatsView })),
);
const FixturesView = lazy(() =>
  import('./views/FixturesView').then((m) => ({ default: m.FixturesView })),
);
const MySquadView = lazy(() =>
  import('./views/MySquadView').then((m) => ({ default: m.MySquadView })),
);
const MilestonesView = lazy(() =>
  import('./views/MilestonesView').then((m) => ({ default: m.MilestonesView })),
);

function ViewFallback() {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-blue-200/70 gap-2.5">
      <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
      <p className="text-xs">Laddar vy...</p>
    </div>
  );
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('prices');
  const {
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
  } = useFantasyData();
  const {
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
    syncSquadFromPicks,
    updatePurchaseCost,
    clearSquadAndWatchlist,
  } = useUserLists(selectedSeasonId);

  const alertCount = useMemo(() => {
    if (!latest) return 0;
    return latest.players.filter(
      (p) => trackedIds.has(p.id) && (p.momentumDirection !== 'stable' || p.status !== 'a'),
    ).length;
  }, [latest, trackedIds]);

  const availableSeasonIds = useMemo(() => new Set(seasons.map((s) => s.id)), [seasons]);
  const selectedSeasonOpt = useMemo(
    () => seasons.find((s) => s.id === selectedSeasonId) ?? null,
    [seasons, selectedSeasonId],
  );

  const handleOpenSeasonFromMilestone = (seasonId: string) => {
    onSelectSeason(seasonId);
    setActiveTab('squad');
  };

  return (
    <Layout
      activeTab={activeTab}
      onChangeTab={setActiveTab}
      meta={latest?.meta ?? null}
      seasons={seasons}
      selectedSeasonId={selectedSeasonId}
      onSelectSeason={onSelectSeason}
      squadCount={squad.length}
      watchlistCount={watchlist.length}
      alertCount={alertCount}
      milestonesCount={milestones?.seasons.length ?? 0}
      loading={loading}
      onReload={reload}
    >
      {loading && !latest ? (
        <div className="flex flex-col items-center justify-center py-24 text-blue-200/70 gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
          <p className="text-sm">Laddar Fantasy Allsvenskan-data...</p>
        </div>
      ) : error && !latest ? (
        <div className="mx-auto max-w-md rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center space-y-3">
          <AlertCircle className="mx-auto h-8 w-8 text-rose-400" />
          <p className="text-sm text-rose-200">{error}</p>
          <button
            type="button"
            onClick={reload}
            className="rounded-xl bg-rose-500 px-4 py-2 text-xs font-bold text-white hover:bg-rose-400"
          >
            Försök igen
          </button>
        </div>
      ) : latest ? (
        <Suspense fallback={<ViewFallback />}>
          {activeTab === 'prices' && (
            <PriceMovementsView
              players={latest.players}
              teams={latest.teams}
              priceHistory={priceHistory?.entries ?? []}
              meta={latest.meta}
              squadIds={squadIds}
              watchlistIds={watchlistIds}
              trackedIds={trackedIds}
              onToggleSquad={toggleSquad}
              onToggleWatchlist={toggleWatchlist}
            />
          )}

          {activeTab === 'stats' && (
            <FormStatsView
              players={latest.players}
              teams={latest.teams}
              squadIds={squadIds}
              watchlistIds={watchlistIds}
              customMetrics={customMetrics}
              onSetCustomMetrics={setCustomMetrics}
              onToggleSquad={toggleSquad}
              onToggleWatchlist={toggleWatchlist}
            />
          )}

          {activeTab === 'fixtures' && (
            <FixturesView
              teams={latest.teams}
              fixtures={fixtures?.fixtures ?? []}
              players={latest.players}
              nextEvent={latest.meta.nextEvent}
              trackedIds={trackedIds}
            />
          )}

          {activeTab === 'squad' && (
            <MySquadView
              seasonId={selectedSeasonId}
              players={latest.players}
              teams={latest.teams}
              fixtures={fixtures?.fixtures ?? []}
              events={latest.events}
              currentEvent={latest.meta.currentEvent}
              nextEvent={latest.meta.nextEvent}
              manager={manager}
              managerEventsPath={selectedSeasonOpt?.managerEventsPath}
              squad={squad}
              watchlist={watchlist}
              squadIds={squadIds}
              watchlistIds={watchlistIds}
              onToggleSquad={toggleSquad}
              onToggleWatchlist={toggleWatchlist}
              onToggleBench={toggleBench}
              onMoveWatchlistToSquad={moveWatchlistToSquad}
              onSeedSampleSquad={seedSampleSquad}
              onSyncFromManager={syncSquadFromPicks}
              onUpdatePurchaseCost={updatePurchaseCost}
              onClearAll={clearSquadAndWatchlist}
            />
          )}

          {activeTab === 'milestones' && (
            <MilestonesView
              milestones={milestones}
              availableSeasonIds={availableSeasonIds}
              onOpenSeason={handleOpenSeasonFromMilestone}
            />
          )}
        </Suspense>
      ) : null}
    </Layout>
  );
}

export default App;
