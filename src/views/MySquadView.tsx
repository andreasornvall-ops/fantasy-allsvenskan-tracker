import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Eye,
  History,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react';
import type {
  Fixture,
  GameweekEvent,
  ManagerData,
  Player,
  PositionId,
  SquadEntry,
  Team,
} from '../types';
import {
  POSITION_BADGE_CLASS,
  POSITION_FULL,
  POSITION_SHORT,
  buildUpcomingFixturesByTeam,
  calculateSellPrice,
  formatCostChange,
  formatNumber,
  formatPrice,
  getDifficultyBadgeClass,
} from '../utils/format';
import { PlayerStatusBadge } from '../components/PlayerStatusBadge';
import {
  ManagerHistorySection,
  ManagerLeaguesSection,
} from '../components/ManagerLeaguesSection';
import { SquadPitchView } from '../components/SquadPitchView';
import { useManagerEvents } from '../hooks/useManagerEvents';

interface Props {
  seasonId: string;
  players: Player[];
  teams: Team[];
  fixtures: Fixture[];
  events: GameweekEvent[];
  currentEvent: number | null;
  nextEvent: number | null;
  manager: ManagerData | null;
  managerEventsPath?: string;
  rivalsPath?: string;
  squad: SquadEntry[];
  watchlist: number[];
  squadIds: Set<number>;
  watchlistIds: Set<number>;
  onToggleSquad: (id: number) => void;
  onToggleWatchlist: (id: number) => void;
  onToggleBench: (id: number) => void;
  onMoveWatchlistToSquad: (id: number) => void;
  onSeedSampleSquad: (players: Player[]) => void;
  onSyncFromManager: (picks: ManagerData['picks']) => void;
  onUpdatePurchaseCost: (playerId: number, purchaseCost: number) => void;
  onClearAll: () => void;
  onOpenPlayer?: (id: number) => void;
}

type SubTab = 'squad' | 'leagues' | 'history';

export function MySquadView({
  seasonId,
  players,
  teams,
  fixtures,
  events,
  currentEvent,
  nextEvent,
  manager,
  managerEventsPath,
  rivalsPath,
  squad,
  watchlist,
  squadIds,
  watchlistIds,
  onToggleSquad,
  onToggleWatchlist,
  onToggleBench,
  onMoveWatchlistToSquad,
  onSeedSampleSquad,
  onSyncFromManager,
  onUpdatePurchaseCost,
  onClearAll,
  onOpenPlayer,
}: Props) {
  const [subTab, setSubTab] = useState<SubTab>('squad');
  const [quickSearch, setQuickSearch] = useState('');
  const [selectedEvent, setSelectedEvent] = useState<number | null>(
    () => manager?.currentEvent ?? currentEvent ?? null,
  );
  const autoSyncedManagerKey = useRef<string | null>(null);
  const { managerEvents, loadingEvents } = useManagerEvents(managerEventsPath, manager?.updatedAt);

  // Reset selected gameweek when season or latest manager round changes
  useEffect(() => {
    setSelectedEvent(manager?.currentEvent ?? currentEvent ?? null);
  }, [seasonId, manager?.currentEvent, currentEvent]);

  const handleInspectEvent = (ev: number) => {
    setSelectedEvent(ev);
    setSubTab('squad');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Auto-sync real Fantasy Allsvenskan squad once when squad is empty for a synced manager
  useEffect(() => {
    if (!manager || manager.picks.length === 0) return;
    const key = `${manager.id}-${manager.currentEvent}`;
    if (autoSyncedManagerKey.current === key) return;
    if (squad.length === 0) {
      autoSyncedManagerKey.current = key;
      onSyncFromManager(manager.picks);
    } else {
      autoSyncedManagerKey.current = key;
    }
  }, [manager, squad.length, onSyncFromManager]);

  // Reset to squad sub-tab if switching to a season without manager data
  useEffect(() => {
    if (!manager && subTab !== 'squad') {
      setSubTab('squad');
    }
  }, [manager, subTab]);

  const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const pickMetaByPlayerId = useMemo(
    () => new Map((manager?.picks ?? []).map((p) => [p.playerId, p])),
    [manager],
  );

  const { byTeam: fixturesByTeam } = useMemo(
    () => buildUpcomingFixturesByTeam(teams, fixtures, nextEvent, 3),
    [teams, fixtures, nextEvent],
  );

  const squadPlayers = useMemo(() => {
    return squad
      .map((entry) => {
        const player = playerById.get(entry.playerId);
        return player ? { entry, player } : null;
      })
      .filter((x): x is { entry: SquadEntry; player: Player } => x !== null);
  }, [squad, playerById]);

  const starters = useMemo(
    () =>
      squadPlayers
        .filter((s) => s.entry.role === 'starter')
        .sort((a, b) => a.player.position - b.player.position || b.player.nowCost - a.player.nowCost),
    [squadPlayers],
  );

  const bench = useMemo(
    () =>
      squadPlayers
        .filter((s) => s.entry.role === 'bench')
        .sort((a, b) => a.player.position - b.player.position || b.player.nowCost - a.player.nowCost),
    [squadPlayers],
  );

  const watchedPlayers = useMemo(() => {
    return watchlist
      .map((id) => playerById.get(id))
      .filter((p): p is Player => Boolean(p))
      .sort((a, b) => Math.abs(b.momentumScore) - Math.abs(a.momentumScore));
  }, [watchlist, playerById]);

  const allTrackedPlayers = useMemo(
    () => [...squadPlayers.map((s) => s.player), ...watchedPlayers],
    [squadPlayers, watchedPlayers],
  );

  const alerts = useMemo(() => {
    return allTrackedPlayers.filter(
      (p) => p.momentumDirection !== 'stable' || p.status !== 'a',
    );
  }, [allTrackedPlayers]);

  const totalValue = squadPlayers.reduce((sum, s) => sum + s.player.nowCost, 0);
  const totalSellValue = squadPlayers.reduce((sum, s) => {
    const buy = s.entry.purchaseCost ?? s.player.nowCost;
    return sum + calculateSellPrice(buy, s.player.nowCost).sellCost;
  }, 0);
  const hasCustomBuyPrices = squadPlayers.some(
    (s) => s.entry.purchaseCost !== undefined && s.entry.purchaseCost !== s.player.nowCost,
  );
  const avgForm =
    starters.length > 0
      ? starters.reduce((sum, s) => sum + s.player.form, 0) / starters.length
      : 0;

  const quickResults = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (q.length < 2) return [];
    return players
      .filter((p) => {
        const team = teamById.get(p.teamId);
        const hay = `${p.webName} ${p.firstName} ${p.secondName} ${team?.shortName ?? ''} ${team?.name ?? ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 6);
  }, [quickSearch, players, teamById]);

  const renderPlayerCard = (
    p: Player,
    mode: 'starter' | 'bench' | 'watchlist',
    squadEntry?: SquadEntry,
  ) => {
    const team = teamById.get(p.teamId);
    const next3 = (fixturesByTeam.get(p.teamId) ?? []).slice(0, 3);
    const pickMeta = pickMetaByPlayerId.get(p.id);
    const purchaseCost = squadEntry?.purchaseCost ?? p.nowCost;
    const sellInfo = mode !== 'watchlist' ? calculateSellPrice(purchaseCost, p.nowCost) : null;

    return (
      <div
        key={p.id}
        className="rounded-xl border border-[#1b325c] bg-slate-900/80 p-3 flex flex-col gap-2.5 hover:border-slate-700 transition-colors"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}
              >
                {POSITION_SHORT[p.position]}
              </span>
              <span className="font-bold text-sm text-white truncate">{p.webName}</span>
              {mode === 'starter' && pickMeta?.isCaptain && (
                <span
                  title="Kapten"
                  className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950 leading-none"
                >
                  C
                </span>
              )}
              {mode === 'starter' && pickMeta?.isViceCaptain && (
                <span
                  title="Vicekapten"
                  className="rounded bg-slate-300 px-1.5 py-0.5 text-[10px] font-black text-slate-950 leading-none"
                >
                  VC
                </span>
              )}
              <span className="text-xs text-slate-400">{team?.shortName}</span>
              <PlayerStatusBadge player={p} compact />
            </div>

            <div className="mt-1 flex items-center gap-3 text-xs text-slate-300 tabular-nums">
              <span className="font-semibold text-white">{formatPrice(p.nowCost)}</span>
              <span>
                Form: <strong className="text-emerald-300">{formatNumber(p.form, 1)}</strong>
              </span>
              <span>{p.totalPoints} p</span>
              {p.momentumDirection === 'rise' && (
                <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-400">
                  <TrendingUp className="h-3 w-3" />+{p.momentumProgress}%
                </span>
              )}
              {p.momentumDirection === 'fall' && (
                <span className="inline-flex items-center gap-0.5 font-semibold text-rose-400">
                  <TrendingDown className="h-3 w-3" />-{p.momentumProgress}%
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {mode !== 'watchlist' ? (
              nextEvent !== null ? (
                <button
                  type="button"
                  onClick={() => onToggleBench(p.id)}
                  title={mode === 'starter' ? 'Flytta till bänken' : 'Flytta till startelvan'}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-emerald-500/40 hover:text-white"
                >
                  <ArrowDownUp className="h-3 w-3" />
                  <span>{mode === 'starter' ? 'Bänk' : 'Start'}</span>
                </button>
              ) : null
            ) : (
              <button
                type="button"
                onClick={() => onMoveWatchlistToSquad(p.id)}
                title="Flytta till Min trupp"
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
              >
                <Plus className="h-3 w-3" />
                <span>Till trupp</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                mode === 'watchlist' ? onToggleWatchlist(p.id) : onToggleSquad(p.id)
              }
              title="Ta bort"
              aria-label={`Ta bort ${p.webName}`}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#1b325c] bg-slate-800/60 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {p.news && (
          <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2 py-1">
            {p.news}
          </p>
        )}

        {/* 50% Resale Clause (Vidareförsäljningsklausul) for squad players */}
        {sellInfo && (
          <div className="flex items-center justify-between gap-2 flex-wrap rounded-lg border border-[#1b325c]/90 bg-slate-950/60 px-2 py-1.5 text-[11px]">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Köpt:</span>
              <button
                type="button"
                onClick={() => onUpdatePurchaseCost(p.id, purchaseCost - 1)}
                aria-label={`Minska inköpspris för ${p.webName}`}
                className="h-7 w-7 rounded-md bg-slate-800 text-slate-200 hover:bg-slate-700 active:scale-95 font-bold leading-none"
              >
                −
              </button>
              <span className="font-semibold text-slate-200 tabular-nums">
                {formatPrice(purchaseCost)}
              </span>
              <button
                type="button"
                onClick={() => onUpdatePurchaseCost(p.id, purchaseCost + 1)}
                aria-label={`Öka inköpspris för ${p.webName}`}
                className="h-7 w-7 rounded-md bg-slate-800 text-slate-200 hover:bg-slate-700 active:scale-95 font-bold leading-none"
              >
                +
              </button>
            </div>

            <div className="flex items-center gap-1.5 tabular-nums">
              <span className="text-slate-400">Sälj (50%):</span>
              <span className="font-bold text-white">{formatPrice(sellInfo.sellCost)}</span>
              {sellInfo.profit !== 0 && (
                <span
                  className={`font-bold ${
                    sellInfo.profit > 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  ({formatCostChange(sellInfo.profit)})
                </span>
              )}
              {sellInfo.protectedFromDrop && (
                <span
                  title="Priset har ökat med ett ojämnt antal 0,1 Mkr – en sänkning på -0,1 påverkar inte ditt säljpris!"
                  className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300"
                >
                  Skyddad -0,1
                </span>
              )}
            </div>
          </div>
        )}

        {/* Next 3 fixtures */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] text-slate-500 mr-0.5">Kommande:</span>
          {next3.length === 0 ? (
            <span className="text-[11px] text-slate-500">Inga matcher</span>
          ) : (
            next3.map((f) => (
              <span
                key={f.fixtureId}
                className={`whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-bold ${getDifficultyBadgeClass(f.difficulty)}`}
              >
                {f.opponentShort} ({f.isHome ? 'H' : 'B'})
              </span>
            ))
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Synced Fantasy Allsvenskan Manager Card */}
      {manager && (
        <section className="rounded-2xl border border-amber-400/30 bg-gradient-to-br from-[#0e1f40] via-[#0e1f40] to-[#1a3366] p-4 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 border border-amber-400/40 text-amber-300">
                <Trophy className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-extrabold text-white truncate">
                    {manager.teamName}
                  </h3>
                  <span className="rounded-full bg-[#132952] px-2 py-0.5 text-[11px] font-semibold text-blue-200">
                    Lag-ID {manager.id}
                  </span>
                  {manager.overallRankPercentage && (
                    <span className="rounded-full bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                      Topp {manager.overallRankPercentage}%
                    </span>
                  )}
                </div>
                <p className="text-xs text-blue-200/70">
                  {manager.managerName}
                  {manager.currentEvent ? ` • Synkad Omgång ${manager.currentEvent}` : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSyncFromManager(manager.picks)}
              className="inline-flex items-center justify-center gap-1.5 self-start sm:self-auto rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300 transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Synka trupp (Omg {manager.currentEvent})</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl bg-slate-950/60 border border-[#1b325c]/80 px-3 py-2.5">
              <div className="text-[11px] text-slate-400">Totalpoäng</div>
              <div className="mt-0.5 text-lg font-extrabold text-white tabular-nums">
                {formatNumber(manager.overallPoints)} p
              </div>
              <div className="text-[11px] text-emerald-400">
                Omg {manager.currentEvent}: {manager.eventPoints} p
              </div>
            </div>

            <div className="rounded-xl bg-slate-950/60 border border-[#1b325c]/80 px-3 py-2.5">
              <div className="text-[11px] text-slate-400">Totalrank</div>
              <div className="mt-0.5 text-lg font-extrabold text-emerald-300 tabular-nums">
                #{manager.overallRank ? formatNumber(manager.overallRank) : '–'}
              </div>
              <div className="text-[11px] text-slate-400">
                Bänkpoäng senast: {manager.pointsOnBench} p
              </div>
            </div>

            <div className="rounded-xl bg-slate-950/60 border border-[#1b325c]/80 px-3 py-2.5">
              <div className="text-[11px] text-slate-400">Lagvärde &amp; Bank</div>
              <div className="mt-0.5 text-lg font-extrabold text-white tabular-nums">
                {formatPrice(manager.teamValue)}
              </div>
              <div className="text-[11px] text-slate-400">
                På banken: {formatPrice(manager.bank)}
              </div>
            </div>

            <div className="rounded-xl bg-slate-950/60 border border-[#1b325c]/80 px-3 py-2.5">
              <div className="text-[11px] text-slate-400">Mina ligor</div>
              <div className="mt-0.5 text-lg font-extrabold text-amber-300 tabular-nums">
                {manager.leagues.length}
              </div>
              <div className="text-[11px] text-slate-400">
                {manager.leagues.filter((l) => l.leagueType === 'x').length} kompisligor
              </div>
            </div>
          </div>

          {/* Sub-tab Switcher (Clean 3-col grid on mobile, inline on sm+) */}
          <div className="grid grid-cols-3 sm:flex items-center gap-1.5 pt-1">
            {(
              [
                { id: 'squad', label: 'Trupp & Bevakning', shortLabel: 'Trupp', Icon: ShieldCheck },
                {
                  id: 'leagues',
                  label: `Mina Ligor (${manager.leagues.length})`,
                  shortLabel: `Ligor (${manager.leagues.length})`,
                  Icon: Trophy,
                },
                { id: 'history', label: 'Säsongshistorik', shortLabel: 'Historik', Icon: History },
              ] as const
            ).map(({ id, label, shortLabel, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2 sm:px-3.5 py-2 text-xs font-bold transition-colors ${
                  subTab === id
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-[#0a1730] text-slate-200 border border-[#1b325c] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="sm:hidden truncate">{shortLabel}</span>
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Sub-tab: Leagues */}
      {manager && subTab === 'leagues' && (
        <ManagerLeaguesSection
          manager={manager}
          players={players}
          teams={teams}
          rivalsPath={rivalsPath}
          onOpenPlayer={onOpenPlayer}
        />
      )}

      {/* Sub-tab: Season History */}
      {manager && subTab === 'history' && (
        <ManagerHistorySection
          manager={manager}
          players={players}
          teams={teams}
          onInspectEvent={handleInspectEvent}
          onOpenPlayer={onOpenPlayer}
        />
      )}

      {/* Sub-tab: Squad & Watchlist */}
      {subTab === 'squad' && (
        <>
          {/* Fantasy Allsvenskan Pitch View (All Past Rounds + Next Round Planner) */}
          <SquadPitchView
            seasonId={seasonId}
            players={players}
            teams={teams}
            fixtures={fixtures}
            events={events}
            currentEvent={currentEvent}
            nextEvent={nextEvent}
            manager={manager}
            managerEvents={managerEvents}
            loadingEvents={loadingEvents}
            selectedEvent={selectedEvent}
            onSelectEvent={setSelectedEvent}
            squad={squad}
            onToggleBench={onToggleBench}
          />

          {/* Quick Search & Demo Controls */}
          <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-4 space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Bygg eller justera trupp &amp; bevakningslista
                </h3>
                <p className="text-xs text-slate-400">
                  Sparas per säsong i din webbläsare (localStorage). Du kan också markera spelare i
                  alla andra flikar.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!manager && (
                  <button
                    type="button"
                    onClick={() => onSeedSampleSquad(players)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 transition-colors"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Fyll exempeltrupp (15 + 5)</span>
                  </button>
                )}
                {(squad.length > 0 || watchlist.length > 0) && (
                  <button
                    type="button"
                    onClick={onClearAll}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-rose-500/40 hover:text-rose-300 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Rensa</span>
                  </button>
                )}
              </div>
            </div>

            {/* Quick Add Input */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Snabbsök spelare att lägga till i trupp eller bevakning..."
                className="w-full rounded-xl border border-slate-700/80 bg-slate-900 pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />

              {quickResults.length > 0 && (
                <div className="mt-2 divide-y divide-slate-800 rounded-xl border border-slate-700 bg-slate-950 overflow-hidden">
                  {quickResults.map((p) => {
                    const team = teamById.get(p.teamId);
                    const inSquad = squadIds.has(p.id);
                    const inWatch = watchlistIds.has(p.id);
                    return (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}
                          >
                            {POSITION_SHORT[p.position]}
                          </span>
                          <span className="font-semibold text-white truncate">{p.webName}</span>
                          <span className="text-xs text-slate-400">
                            {team?.shortName} • {formatPrice(p.nowCost)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onToggleSquad(p.id)}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                              inSquad
                                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                                : 'border-slate-700 bg-slate-800 text-slate-200 hover:border-emerald-500/40'
                            }`}
                          >
                            {inSquad ? 'I trupp' : '+ Trupp'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleWatchlist(p.id)}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                              inWatch
                                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                                : 'border-slate-700 bg-slate-800 text-slate-200 hover:border-amber-500/40'
                            }`}
                          >
                            {inWatch ? 'Bevakad' : '+ Bevaka'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Price & Injury Alerts */}
          {alerts.length > 0 && (
            <section className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <h3 className="text-sm font-bold">
                  Prisvarningar &amp; statusnotiser ({alerts.length})
                </h3>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {alerts.map((p) => {
                  const team = teamById.get(p.teamId);
                  const isSquad = squadIds.has(p.id);
                  return (
                    <div
                      key={p.id}
                      className="rounded-xl border border-amber-500/20 bg-slate-950/70 px-3 py-2 text-xs flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-white truncate">{p.webName}</span>
                          <span className="text-slate-400">{team?.shortName}</span>
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                            {isSquad ? 'Trupp' : 'Bevakning'}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 flex-wrap">
                          {p.momentumDirection === 'rise' && (
                            <span className="font-semibold text-emerald-400">
                              Nära höjning ({p.momentumProgress}%)
                            </span>
                          )}
                          {p.momentumDirection === 'fall' && (
                            <span className="font-semibold text-rose-400">
                              Risk för sänkning (-{p.momentumProgress}%)
                            </span>
                          )}
                          <PlayerStatusBadge player={p} />
                        </div>
                      </div>
                      <span className="font-bold text-white tabular-nums shrink-0">
                        {formatPrice(p.nowCost)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Squad Summary KPIs */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-3.5">
              <div className="text-xs text-slate-400">Truppstorlek</div>
              <p className="mt-1 text-xl font-bold text-white tabular-nums">
                {squadPlayers.length}{' '}
                <span className="text-xs font-normal text-slate-400">/ 15</span>
              </p>
              <p className="text-[11px] text-slate-400">
                {starters.length} start • {bench.length} bänk
              </p>
            </div>

            <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-3.5">
              <div className="text-xs text-slate-400">Truppvärde</div>
              <p className="mt-1 text-xl font-bold text-emerald-400 tabular-nums">
                {formatPrice(totalValue)}
              </p>
              <p className="text-[11px] text-slate-400">
                {hasCustomBuyPrices
                  ? `Säljpris (50%): ${formatPrice(totalSellValue)}`
                  : 'Sammanlagt nuvärde'}
              </p>
            </div>

            <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-3.5">
              <div className="text-xs text-slate-400">Snittform (Startelva)</div>
              <p className="mt-1 text-xl font-bold text-white tabular-nums">
                {formatNumber(avgForm, 1)}
              </p>
              <p className="text-[11px] text-slate-400">Poäng per match</p>
            </div>

            <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-3.5">
              <div className="text-xs text-slate-400">Bevakningslista</div>
              <p className="mt-1 text-xl font-bold text-amber-300 tabular-nums">
                {watchedPlayers.length}
              </p>
              <p className="text-[11px] text-slate-400">Spelare på radarn</p>
            </div>
          </div>

          {/* Startelva & Bänk */}
          <div className="grid gap-6 lg:grid-cols-3">
            <section className="lg:col-span-2 rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-sm font-bold text-white">Startelva ({starters.length})</h3>
                </div>
                <span className="text-xs text-slate-400">Grupperad efter position</span>
              </div>

              {starters.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 p-8 text-center space-y-2">
                  <p className="text-sm text-slate-300 font-medium">Din startelva är tom</p>
                  <p className="text-xs text-slate-400">
                    {manager
                      ? 'Klicka "Synka trupp" ovan eller använd snabbsöket för att lägga till spelare.'
                      : 'Använd snabbsöket ovan, klicka "Fyll exempeltrupp" eller tryck på sköld-ikonen på valfri spelare i appen.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {([1, 2, 3, 4] as PositionId[]).map((pos) => {
                    const group = starters.filter((s) => s.player.position === pos);
                    if (group.length === 0) return null;
                    return (
                      <div key={pos} className="space-y-2">
                        <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          {POSITION_FULL[pos]} ({group.length})
                        </div>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          {group.map(({ entry, player }) =>
                            renderPlayerCard(player, 'starter', entry),
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Bench */}
              <div className="pt-3 border-t border-[#1b325c] space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Bänk ({bench.length})
                </h4>
                {bench.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Inga avbytare ännu – tryck på &quot;Bänk&quot; på en startspelare för att
                    rotera.
                  </p>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {bench.map(({ entry, player }) => renderPlayerCard(player, 'bench', entry))}
                  </div>
                )}
              </div>
            </section>

            {/* Watchlist */}
            <section className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-4 space-y-3 h-fit">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Eye className="h-4 w-4 text-amber-400" />
                  <h3 className="text-sm font-bold text-white">
                    Bevakningslista ({watchedPlayers.length})
                  </h3>
                </div>
              </div>

              {watchedPlayers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
                  Tryck på ögon-ikonen på intressanta spelare för att följa pris och schema här.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {watchedPlayers.map((player) => renderPlayerCard(player, 'watchlist'))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
