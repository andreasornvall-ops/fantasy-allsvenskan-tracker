import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, GitCompare, Loader2 } from 'lucide-react';
import type { TabId } from './types';
import { useFantasyData } from './hooks/useFantasyData';
import { useUserLists } from './hooks/useUserLists';
import { usePlayerTags } from './hooks/usePlayerTags';
import { Layout } from './components/Layout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PriceMovementsView } from './views/PriceMovementsView';
import type { ToolsSubTab } from './views/ToolsView';

const PlayerDetailModal = lazy(() =>
  import('./components/PlayerDetailModal').then((m) => ({ default: m.PlayerDetailModal })),
);
const QuickSearchModal = lazy(() =>
  import('./components/QuickSearchModal').then((m) => ({ default: m.QuickSearchModal })),
);
const BackupModal = lazy(() =>
  import('./components/BackupModal').then((m) => ({ default: m.BackupModal })),
);

const prefetchedTabs = new Set<TabId>();

function prefetchTabChunk(tab: TabId) {
  if (prefetchedTabs.has(tab)) return;
  prefetchedTabs.add(tab);
  if (tab === 'stats') void import('./views/FormStatsView');
  else if (tab === 'fixtures') void import('./views/FixturesView');
  else if (tab === 'squad') void import('./views/MySquadView');
  else if (tab === 'tools') void import('./views/ToolsView');
  else if (tab === 'milestones') void import('./views/MilestonesView');
}

const VALID_TABS: TabId[] = ['prices', 'stats', 'fixtures', 'squad', 'tools', 'milestones'];

function readTabFromHash(): TabId {
  const hash = window.location.hash.replace(/^#/, '') as TabId;
  return VALID_TABS.includes(hash) ? hash : 'prices';
}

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
  const [activeTab, setActiveTabState] = useState<TabId>(() => readTabFromHash());
  const [modalPlayerId, setModalPlayerId] = useState<number | null>(null);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [toolsInitialSubTab, setToolsInitialSubTab] = useState<ToolsSubTab>('compare');
  const { annotations, toggleTag, setNote } = usePlayerTags();

  const setActiveTab = useCallback((tab: TabId) => {
    setActiveTabState(tab);
    if (window.location.hash !== `#${tab}`) {
      window.history.pushState(null, '', `#${tab}`);
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  // Sync browser/Android back button with URL hash
  useEffect(() => {
    const onHash = () => setActiveTabState(readTabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Global Quick Search keyboard shortcut (Ctrl/Cmd+K or '/')
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSearchOpen((v) => !v);
      } else if (
        e.key === '/' &&
        !quickSearchOpen &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)
      ) {
        e.preventDefault();
        setQuickSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [quickSearchOpen]);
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
      onOpenSearch={latest ? () => setQuickSearchOpen(true) : undefined}
      onOpenBackup={() => setBackupOpen(true)}
      onPrefetchTab={prefetchTabChunk}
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
        <ErrorBoundary resetKey={`${activeTab}-${selectedSeasonId}`}>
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
              annotations={annotations}
            />
          )}

          {activeTab === 'fixtures' && (
            <FixturesView
              seasonId={selectedSeasonId}
              teams={latest.teams}
              fixtures={fixtures?.fixtures ?? []}
              players={latest.players}
              events={latest.events}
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
        </ErrorBoundary>
      ) : null}

      {/* Floating Compare Pill when 1-3 players are queued */}
      {compareIds.length > 0 && activeTab !== 'tools' && (
        <button
          type="button"
          onClick={() => {
            setToolsInitialSubTab('compare');
            setActiveTab('tools');
          }}
          className="fixed bottom-20 md:bottom-6 right-4 z-40 inline-flex items-center gap-2 rounded-full border border-amber-400/60 bg-[#0a1730]/95 backdrop-blur px-4 py-2.5 text-xs font-extrabold text-amber-300 shadow-lg shadow-black/40 hover:bg-amber-400 hover:text-slate-950 transition-colors"
        >
          <GitCompare className="h-4 w-4" />
          <span>Jämför ({compareIds.length}/3) →</span>
        </button>
      )}

      {backupOpen && (
        <Suspense fallback={null}>
          <BackupModal onClose={() => setBackupOpen(false)} />
        </Suspense>
      )}

      {quickSearchOpen && latest && (
        <Suspense fallback={null}>
          <QuickSearchModal
            players={latest.players}
            teams={latest.teams}
            squadIds={squadIds}
            watchlistIds={watchlistIds}
            onSelectPlayer={(id) => setModalPlayerId(id)}
            onClose={() => setQuickSearchOpen(false)}
          />
        </Suspense>
      )}

      {modalPlayer && latest && (
        <ErrorBoundary resetKey={`modal-${modalPlayer.id}`} label="Spelarkort">
          <Suspense fallback={null}>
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
              annotation={annotations[modalPlayer.id]}
              onToggleTag={(tag) => toggleTag(modalPlayer.id, tag)}
              onChangeNote={(note) => setNote(modalPlayer.id, note)}
              onClose={() => setModalPlayerId(null)}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </Layout>
  );
}

export default App;
