import { useMemo, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import type { TabId } from './types';
import { useFantasyData } from './hooks/useFantasyData';
import { useUserLists } from './hooks/useUserLists';
import { Layout } from './components/Layout';
import { PriceMovementsView } from './views/PriceMovementsView';
import { FormStatsView } from './views/FormStatsView';
import { FixturesView } from './views/FixturesView';
import { MySquadView } from './views/MySquadView';
import { MilestonesView } from './views/MilestonesView';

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
        <>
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
        </>
      ) : null}
    </Layout>
  );
}

export default App;
