import { Suspense, lazy, useMemo, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import type { TabId } from './types';
import { useFantasyData } from './hooks/useFantasyData';
import { useUserLists } from './hooks/useUserLists';
import { Layout } from './components/Layout';
import { PriceMovementsView } from './views/PriceMovementsView';
import { PlayerDetailModal } from './components/PlayerDetailModal';
import type { ToolsSubTab } from './views/ToolsView';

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
const ToolsView = lazy(() =>
  import('./views/ToolsView').then((m) => ({ default: m.ToolsView })),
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
  const [modalPlayerId, setModalPlayerId] = useState<number | null>(null);
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [toolsInitialSubTab, setToolsInitialSubTab] = useState<ToolsSubTab>('compare');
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

  const handleToggleCompare = (id: number) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return prev;
      return [...prev, id];
    });
  };

  const modalPlayer = useMemo(
    () => (modalPlayerId !== null ? latest?.players.find((p) => p.id === modalPlayerId) ?? null : null),
    [modalPlayerId, latest],
  );

  return (
    <Layout
      activeTab={activeTab}
      onChangeTab={setActiveTab}
      meta={latest?.meta ?? null}
      events={latest?.events ?? []}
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
              onOpenPlayer={setModalPlayerId}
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
              onOpenPlayer={setModalPlayerId}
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
              rivalsPath={selectedSeasonOpt?.rivalsPath}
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
              onOpenPlayer={setModalPlayerId}
            />
          )}

          {activeTab === 'tools' && (
            <ToolsView
              seasonId={selectedSeasonId}
              players={latest.players}
              teams={latest.teams}
              fixtures={fixtures?.fixtures ?? []}
              events={latest.events}
              currentEvent={latest.meta.currentEvent}
              nextEvent={latest.meta.nextEvent}
              manager={manager}
              playerGwPath={selectedSeasonOpt?.playerGwPath}
              managerEventsPath={selectedSeasonOpt?.managerEventsPath}
              squad={squad}
              squadIds={squadIds}
              watchlistIds={watchlistIds}
              compareIds={compareIds}
              initialSubTab={toolsInitialSubTab}
              onAddCompare={(id) =>
                setCompareIds((prev) => (prev.includes(id) || prev.length >= 3 ? prev : [...prev, id]))
              }
              onRemoveCompare={(id) => setCompareIds((prev) => prev.filter((x) => x !== id))}
              onClearCompare={() => setCompareIds([])}
              onToggleSquad={toggleSquad}
              onToggleWatchlist={toggleWatchlist}
              onOpenPlayer={setModalPlayerId}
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

      {modalPlayer && latest && (
        <PlayerDetailModal
          player={modalPlayer}
          teams={latest.teams}
          fixtures={fixtures?.fixtures ?? []}
          events={latest.events}
          nextEvent={latest.meta.nextEvent}
          priceHistory={priceHistory?.entries ?? []}
          playerGwPath={selectedSeasonOpt?.playerGwPath}
          inSquad={squadIds.has(modalPlayer.id)}
          inWatchlist={watchlistIds.has(modalPlayer.id)}
          inCompare={compareIds.includes(modalPlayer.id)}
          compareFull={compareIds.length >= 3}
          onToggleSquad={() => toggleSquad(modalPlayer.id)}
          onToggleWatchlist={() => toggleWatchlist(modalPlayer.id)}
          onToggleCompare={() => {
            const willAdd = !compareIds.includes(modalPlayer.id);
            handleToggleCompare(modalPlayer.id);
            if (willAdd && compareIds.length >= 1) {
              setToolsInitialSubTab('compare');
              setActiveTab('tools');
              setModalPlayerId(null);
            }
          }}
          onClose={() => setModalPlayerId(null)}
        />
      )}
    </Layout>
  );
}

export default App;
