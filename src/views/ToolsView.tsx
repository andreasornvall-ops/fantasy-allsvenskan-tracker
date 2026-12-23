import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Coins,
  Crown,
  Flame,
  Gem,
  GitCompare,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  Wand2,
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
  POSITION_SHORT,
  calculateSellPrice,
  formatNumber,
  formatPrice,
  getDifficultyBadgeClass,
} from '../utils/format';
import {
  avgDifficulty,
  buildFixtureIndex,
  expectedPointsForEvent,
  expectedPointsOverEvents,
  getUpcomingEvents,
  pickBestXI,
} from '../utils/analytics';
import { PlayerStatusBadge } from '../components/PlayerStatusBadge';
import { TrackActions } from '../components/TrackActions';
import { PlayerComparePanel } from '../components/PlayerComparePanel';

const DraftBuilderPanel = lazy(() =>
  import('../components/DraftBuilderPanel').then((m) => ({ default: m.DraftBuilderPanel })),
);
const DreamTeamPanel = lazy(() =>
  import('../components/DreamTeamPanel').then((m) => ({ default: m.DreamTeamPanel })),
);
const BudgetEnablersPanel = lazy(() =>
  import('../components/BudgetEnablersPanel').then((m) => ({ default: m.BudgetEnablersPanel })),
);
const TrendRadarPanel = lazy(() =>
  import('../components/TrendRadarPanel').then((m) => ({ default: m.TrendRadarPanel })),
);

export type ToolsSubTab =
  | 'compare'
  | 'captain'
  | 'planner'
  | 'draft'
  | 'dreamteam'
  | 'trends'
  | 'budget'
  | 'differentials'
  | 'injuries';

interface Props {
  seasonId: string;
  players: Player[];
  teams: Team[];
  fixtures: Fixture[];
  events: GameweekEvent[];
  currentEvent: number | null;
  nextEvent: number | null;
  manager: ManagerData | null;
  playerGwPath?: string;
  managerEventsPath?: string;
  squad: SquadEntry[];
  squadIds: Set<number>;
  watchlistIds: Set<number>;
  compareIds: number[];
  initialSubTab?: ToolsSubTab;
  onAddCompare: (id: number) => void;
  onRemoveCompare: (id: number) => void;
  onClearCompare: () => void;
  onToggleSquad: (id: number) => void;
  onToggleWatchlist: (id: number) => void;
  onOpenPlayer: (id: number) => void;
}

interface PlannedTransfer {
  id: string;
  event: number;
  outId: number;
  inId: number;
}

function readPlannedTransfers(key: string): PlannedTransfer[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as PlannedTransfer[]) : [];
  } catch {
    return [];
  }
}

export function ToolsView({
  seasonId,
  players,
  teams,
  fixtures,
  events,
  currentEvent,
  nextEvent,
  manager,
  playerGwPath,
  managerEventsPath,
  squad,
  squadIds,
  watchlistIds,
  compareIds,
  initialSubTab = 'compare',
  onAddCompare,
  onRemoveCompare,
  onClearCompare,
  onToggleSquad,
  onToggleWatchlist,
  onOpenPlayer,
}: Props) {
  const [subTab, setSubTab] = useState<ToolsSubTab>(initialSubTab);

  // Sync if user opens Compare from PlayerDetailModal
  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const index = useMemo(
    () => buildFixtureIndex(teams, fixtures, nextEvent),
    [teams, fixtures, nextEvent],
  );

  // Upcoming 5 events (or last 5 events as reference when season is finished)
  const realUpcoming = useMemo(
    () => getUpcomingEvents(index, events, nextEvent, 5),
    [index, events, nextEvent],
  );
  const referenceEvents = useMemo(
    () => (realUpcoming.length > 0 ? realUpcoming : index.allEvents.slice(-5)),
    [realUpcoming, index.allEvents],
  );
  const isFinishedSim = realUpcoming.length === 0;
  const targetEvent = referenceEvents[0] ?? currentEvent ?? 1;

  // ==================== 1. CAPTAIN RANKINGS (lazy-computed only when active) ====================
  const captainRankings = useMemo(() => {
    if (subTab !== 'captain') return { overall: [], mySquad: [] };
    const scored = players
      .filter((p) => p.minutes >= 180 && p.status !== 'i' && p.status !== 's' && p.status !== 'u')
      .map((p) => {
        const xp = expectedPointsForEvent(p, index, targetEvent);
        const cells = index.byTeamEvent.get(p.teamId)?.get(targetEvent) ?? [];
        const p90 = p.pointsPer90 ?? (p.minutes >= 90 ? (p.totalPoints / p.minutes) * 90 : 0);
        const score = xp * 0.7 + p.form * 0.2 + p90 * 0.1;
        return { player: p, xp, cells, p90, score };
      })
      .sort((a, b) => b.score - a.score);

    return {
      overall: scored.slice(0, 10),
      mySquad: scored.filter((s) => squadIds.has(s.player.id)).slice(0, 5),
    };
  }, [subTab, players, index, targetEvent, squadIds]);

  // ==================== 2. MULTI-GW TRANSFER PLANNER ====================
  const plannerKey = `fa_tracker_transfer_plan_v1:${seasonId}`;
  const [transfers, setTransfers] = useState<PlannedTransfer[]>(() =>
    readPlannedTransfers(plannerKey),
  );
  const [plannerGw, setPlannerGw] = useState<number>(targetEvent);
  const [outId, setOutId] = useState<number | null>(null);
  const [inSearch, setInSearch] = useState('');

  useEffect(() => {
    setTransfers(readPlannedTransfers(plannerKey));
    setPlannerGw(targetEvent);
    setOutId(null);
  }, [plannerKey, targetEvent]);

  const saveTransfers = (next: PlannedTransfer[]) => {
    setTransfers(next);
    try {
      localStorage.setItem(plannerKey, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  // Simulate squad, bank, FTs, hits & projected XI across referenceEvents (only when active)
  const plannerTimeline = useMemo(() => {
    if (subTab !== 'planner') return [];
    const baseSquadIds =
      squad.length > 0
        ? squad.map((s) => s.playerId)
        : (manager?.picks ?? []).map((p) => p.playerId);
    const buyPriceById = new Map<number, number>();
    for (const s of squad) {
      const pl = playerById.get(s.playerId);
      buyPriceById.set(s.playerId, s.purchaseCost ?? pl?.nowCost ?? 0);
    }

    let curIds = [...baseSquadIds];
    let bank = manager?.bank ?? 15; // in 0.1 Mkr units
    let freeTransfers = 1;

    return referenceEvents.map((ev) => {
      const gwTransfers = transfers.filter((t) => t.event === ev);
      for (const tr of gwTransfers) {
        const idx = curIds.indexOf(tr.outId);
        const pOut = playerById.get(tr.outId);
        const pIn = playerById.get(tr.inId);
        if (idx !== -1 && pOut && pIn) {
          const buy = buyPriceById.get(tr.outId) ?? pOut.nowCost;
          const sell = calculateSellPrice(buy, pOut.nowCost).sellCost;
          bank += sell - pIn.nowCost;
          curIds[idx] = tr.inId;
          buyPriceById.set(tr.inId, pIn.nowCost);
        }
      }
      const used = gwTransfers.length;
      const hits = Math.max(0, used - freeTransfers) * 4;
      const ftBefore = freeTransfers;
      freeTransfers = used === 0 ? Math.min(5, freeTransfers + 1) : Math.max(1, freeTransfers - used + 1);

      const squadPlayers = curIds
        .map((id) => playerById.get(id))
        .filter((p): p is Player => Boolean(p));
      const best = pickBestXI(squadPlayers, (p) => expectedPointsForEvent(p, index, ev));
      const capBonus = best.captainId
        ? expectedPointsForEvent(playerById.get(best.captainId)!, index, ev)
        : 0;

      return {
        event: ev,
        squadPlayers,
        gwTransfers,
        bank,
        ftBefore,
        hits,
        projectedPoints: best.total + capBonus - hits,
        captainId: best.captainId,
      };
    });
  }, [subTab, squad, manager, playerById, referenceEvents, transfers, index]);

  const activePlannerStep =
    plannerTimeline.find((s) => s.event === plannerGw) ?? plannerTimeline[0] ?? null;
  const outPlayer = outId ? playerById.get(outId) ?? null : null;

  const replacementCandidates = useMemo(() => {
    if (!outPlayer || !activePlannerStep) return [];
    const currentSet = new Set(activePlannerStep.squadPlayers.map((p) => p.id));
    const q = inSearch.trim().toLowerCase();
    const buy = squad.find((s) => s.playerId === outPlayer.id)?.purchaseCost ?? outPlayer.nowCost;
    const sellPrice = calculateSellPrice(buy, outPlayer.nowCost).sellCost;
    const maxBudget = activePlannerStep.bank + sellPrice;

    return players
      .filter((p) => p.position === outPlayer.position && !currentSet.has(p.id))
      .filter((p) => {
        if (!q) return p.nowCost <= maxBudget + 10;
        const tm = teamById.get(p.teamId);
        return `${p.webName} ${p.firstName} ${p.secondName} ${tm?.shortName ?? ''}`
          .toLowerCase()
          .includes(q);
      })
      .map((p) => ({
        player: p,
        affordable: p.nowCost <= maxBudget,
        xp5: expectedPointsOverEvents(p, index, referenceEvents),
      }))
      .sort((a, b) => Number(b.affordable) - Number(a.affordable) || b.xp5 - a.xp5)
      .slice(0, 8);
  }, [outPlayer, activePlannerStep, inSearch, players, squad, teamById, index, referenceEvents]);

  // ==================== 3. DIFFERENTIALS ("GULDKORN") ====================
  const [diffMaxOwn, setDiffMaxOwn] = useState<number>(10);
  const [diffPos, setDiffPos] = useState<PositionId | 'all'>('all');
  const [diffMaxPrice, setDiffMaxPrice] = useState<number>(14);

  const differentials = useMemo(() => {
    if (subTab !== 'differentials') return [];
    const maxCost = Math.round(diffMaxPrice * 10);
    return players
      .filter(
        (p) =>
          p.selectedByPercent <= diffMaxOwn &&
          p.minutes >= 270 &&
          p.status === 'a' &&
          p.nowCost <= maxCost &&
          (diffPos === 'all' || p.position === diffPos),
      )
      .map((p) => {
        const xp5 = expectedPointsOverEvents(p, index, referenceEvents);
        const fdr5 = avgDifficulty(p.teamId, index, referenceEvents);
        const p90 = p.pointsPer90 ?? (p.minutes >= 90 ? (p.totalPoints / p.minutes) * 90 : 0);
        const gemScore = xp5 * 1.1 + p.form * 1.4 + p90 * 1.2 - fdr5 * 1.5;
        return { player: p, xp5, fdr5, p90, gemScore };
      })
      .sort((a, b) => b.gemScore - a.gemScore)
      .slice(0, 20);
  }, [subTab, players, diffMaxOwn, diffPos, diffMaxPrice, index, referenceEvents]);

  // ==================== 4. INJURIES & FLAGS FEED ====================
  const [injFilter, setInjFilter] = useState<'all' | 'tracked' | 'i' | 'd' | 's'>('all');

  const flaggedPlayers = useMemo(() => {
    if (subTab !== 'injuries') return [];
    return players
      .filter((p) => p.status !== 'a')
      .filter((p) => {
        if (injFilter === 'tracked') return squadIds.has(p.id) || watchlistIds.has(p.id);
        if (injFilter === 'i' || injFilter === 'd' || injFilter === 's') return p.status === injFilter;
        return true;
      })
      .sort((a, b) => b.selectedByPercent - a.selectedByPercent || b.totalPoints - a.totalPoints)
      .slice(0, 60);
  }, [subTab, players, injFilter, squadIds, watchlistIds]);

  const injuryCounts = useMemo(() => {
    let i = 0;
    let d = 0;
    let s = 0;
    let tracked = 0;
    for (const p of players) {
      if (p.status === 'a') continue;
      if (p.status === 'i') i++;
      else if (p.status === 'd') d++;
      else if (p.status === 's') s++;
      if (squadIds.has(p.id) || watchlistIds.has(p.id)) tracked++;
    }
    return { total: i + d + s, i, d, s, tracked };
  }, [players, squadIds, watchlistIds]);

  const SUB_TABS: { id: ToolsSubTab; label: string; Icon: typeof GitCompare; badge?: number }[] = [
    { id: 'compare', label: 'Jämför', Icon: GitCompare, badge: compareIds.length || undefined },
    { id: 'captain', label: 'Kapten', Icon: Crown },
    { id: 'planner', label: 'Planerare', Icon: ArrowRightLeft, badge: transfers.length || undefined },
    { id: 'draft', label: 'Frikort', Icon: Wand2 },
    { id: 'dreamteam', label: 'Drömelva', Icon: Trophy },
    { id: 'trends', label: 'Trender', Icon: Flame },
    { id: 'budget', label: 'Budget', Icon: Coins },
    { id: 'differentials', label: 'Guldkorn', Icon: Gem },
    { id: 'injuries', label: 'Skador', Icon: AlertTriangle, badge: injuryCounts.tracked || undefined },
  ];

  return (
    <div className="space-y-4">
      {/* Sub-tab bar (3x3 clean grid on mobile, inline flex on md+) */}
      <div className="grid grid-cols-3 md:flex md:flex-wrap gap-1 rounded-2xl border border-[#1b325c] bg-[#0a1730] p-1">
        {SUB_TABS.map(({ id, label, Icon, badge }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`relative inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-xl px-1 sm:px-3 py-1.5 sm:py-2 text-[10px] sm:text-xs font-bold transition-colors ${
              subTab === id
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:bg-[#132952] hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{label}</span>
            {badge !== undefined && badge > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.2 text-[9px] font-black ${
                  subTab === id ? 'bg-slate-950/20 text-slate-950' : 'bg-amber-400/20 text-amber-300'
                }`}
              >
                {badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* 1. COMPARE */}
      {subTab === 'compare' && (
        <PlayerComparePanel
          players={players}
          teams={teams}
          fixtures={fixtures}
          events={events}
          nextEvent={nextEvent}
          compareIds={compareIds}
          onAddCompare={onAddCompare}
          onRemoveCompare={onRemoveCompare}
          onClearCompare={onClearCompare}
          onOpenPlayer={onOpenPlayer}
        />
      )}

      {/* 2. CAPTAIN PICKER */}
      {subTab === 'captain' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-amber-400/30 bg-[#0e1f40] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Crown className="h-4 w-4 text-amber-400" />
                Kaptensväljare – Omgång {targetEvent}
              </h3>
              <p className="text-xs text-slate-400">
                Rankad efter förväntade poäng (xP), form, poäng/90, hemmafördel och motståndets FDR.
                {isFinishedSim ? ' (Visar referens utifrån avslutad säsong.)' : ''}
              </p>
            </div>
          </div>

          {captainRankings.mySquad.length > 0 && (
            <section className="rounded-2xl border border-emerald-500/30 bg-[#0e1f40] overflow-hidden">
              <div className="border-b border-[#1b325c] bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-300">
                Bästa kaptensval i din egen trupp
              </div>
              <div className="divide-y divide-[#1b325c]/60">
                {captainRankings.mySquad.map((row, idx) => {
                  const tm = teamById.get(row.player.teamId);
                  return (
                    <div key={row.player.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-5 font-black ${idx === 0 ? 'text-amber-300' : 'text-slate-400'}`}>
                          #{idx + 1}
                        </span>
                        <span className={`rounded border px-1 py-0.5 text-[9px] font-bold ${POSITION_BADGE_CLASS[row.player.position]}`}>
                          {POSITION_SHORT[row.player.position]}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenPlayer(row.player.id)}
                          className="font-bold text-white hover:text-amber-300 truncate"
                        >
                          {row.player.webName}
                        </button>
                        <span className="text-slate-400">{tm?.shortName}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 tabular-nums">
                        {row.cells.map((c) => (
                          <span key={c.fixtureId} className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${getDifficultyBadgeClass(c.difficulty)}`}>
                            {c.opponentShort}({c.isHome ? 'H' : 'B'})
                          </span>
                        ))}
                        <span className="rounded-lg bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 font-extrabold text-amber-300">
                          {formatNumber(row.xp, 1)} xP
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] overflow-hidden">
            <div className="border-b border-[#1b325c] px-4 py-2.5 text-xs font-bold text-white">
              Topp 10 kaptensval i Allsvenskan
            </div>
            <div className="divide-y divide-[#1b325c]/60">
              {captainRankings.overall.map((row, idx) => {
                const tm = teamById.get(row.player.teamId);
                return (
                  <div key={row.player.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`w-5 font-black ${idx < 3 ? 'text-amber-300' : 'text-slate-400'}`}>
                        {idx + 1}.
                      </span>
                      <span className={`rounded border px-1 py-0.5 text-[9px] font-bold ${POSITION_BADGE_CLASS[row.player.position]}`}>
                        {POSITION_SHORT[row.player.position]}
                      </span>
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenPlayer(row.player.id)}
                          className="font-bold text-white hover:text-amber-300 truncate block"
                        >
                          {row.player.webName}
                        </button>
                        <div className="text-[10px] text-slate-400">
                          {tm?.shortName} • Form {formatNumber(row.player.form, 1)} • {formatNumber(row.player.selectedByPercent, 1)}% äg
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 tabular-nums">
                      <div className="flex gap-1">
                        {row.cells.map((c) => (
                          <span key={c.fixtureId} className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${getDifficultyBadgeClass(c.difficulty)}`}>
                            {c.opponentShort}({c.isHome ? 'H' : 'B'})
                          </span>
                        ))}
                      </div>
                      <span className="rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 font-extrabold text-emerald-300">
                        {formatNumber(row.xp, 1)} xP
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* 3. MULTI-GW TRANSFER PLANNER */}
      {subTab === 'planner' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <ArrowRightLeft className="h-4 w-4 text-amber-400" />
                  Transfer-planerare ({referenceEvents.length} omgångar)
                </h3>
                <p className="text-xs text-slate-400">
                  Planera byten, fria byten, 50 %-säljpris och minuspoäng (−4) flera omgångar framåt.
                  {isFinishedSim ? ' Simulerar mot de 5 sista omgångarna.' : ''}
                </p>
              </div>
              {transfers.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    saveTransfers([]);
                    setOutId(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-rose-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Nollställ plan
                </button>
              )}
            </div>

            {/* GW timeline pills */}
            <div className="grid grid-cols-5 gap-1.5">
              {plannerTimeline.map((step) => {
                const active = activePlannerStep?.event === step.event;
                return (
                  <button
                    key={step.event}
                    type="button"
                    onClick={() => {
                      setPlannerGw(step.event);
                      setOutId(null);
                    }}
                    className={`rounded-xl border p-2 text-center transition-colors tabular-nums ${
                      active
                        ? 'border-amber-400 bg-amber-400/15 text-white'
                        : 'border-[#1b325c] bg-[#060f21] text-slate-300 hover:border-blue-400/50'
                    }`}
                  >
                    <div className="text-[10px] font-bold text-amber-300">Omg {step.event}</div>
                    <div className="text-xs font-extrabold text-white mt-0.5">
                      {formatNumber(step.projectedPoints, 0)} xP
                    </div>
                    <div className="text-[9px] text-slate-400">
                      {step.ftBefore} FT{step.hits > 0 ? ` • −${step.hits}` : ''}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {activePlannerStep && (
            <div className="grid gap-4 lg:grid-cols-2">
              {/* Left: Squad in selected GW */}
              <section className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-white">
                    Trupp i Omg {activePlannerStep.event} (tryck för att byta ut)
                  </span>
                  <span
                    className={`font-extrabold tabular-nums ${
                      activePlannerStep.bank < 0 ? 'text-rose-400' : 'text-emerald-300'
                    }`}
                  >
                    Bank: {formatPrice(activePlannerStep.bank)}
                  </span>
                </div>

                {activePlannerStep.squadPlayers.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">
                    Din trupp är tom – lägg till spelare under Min Trupp först.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {activePlannerStep.squadPlayers
                      .slice()
                      .sort((a, b) => a.position - b.position || b.nowCost - a.nowCost)
                      .map((p) => {
                        const tm = teamById.get(p.teamId);
                        const isPicked = outId === p.id;
                        const xp = expectedPointsForEvent(p, index, activePlannerStep.event);
                        const cells = index.byTeamEvent.get(p.teamId)?.get(activePlannerStep.event) ?? [];
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setOutId(isPicked ? null : p.id)}
                            className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                              isPicked
                                ? 'border-amber-400 bg-amber-400/15'
                                : 'border-[#1b325c] bg-[#060f21]/80 hover:border-blue-400/50'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`rounded border px-1 py-0.5 text-[9px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}>
                                {POSITION_SHORT[p.position]}
                              </span>
                              <span className="font-bold text-white truncate">{p.webName}</span>
                              {activePlannerStep.captainId === p.id && (
                                <span className="rounded bg-amber-400 px-1 text-[9px] font-black text-slate-950">C</span>
                              )}
                              <span className="text-slate-400">{tm?.shortName}</span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 tabular-nums">
                              {cells.slice(0, 1).map((c) => (
                                <span key={c.fixtureId} className={`rounded border px-1 py-0.5 text-[9px] font-bold ${getDifficultyBadgeClass(c.difficulty)}`}>
                                  {c.opponentShort}({c.isHome ? 'H' : 'B'})
                                </span>
                              ))}
                              <span className="text-emerald-300 font-bold">{formatNumber(xp, 1)}</span>
                              <span className="text-slate-400">{formatPrice(p.nowCost)}</span>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                )}
              </section>

              {/* Right: Replacement picker + planned transfers list */}
              <section className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-3.5 space-y-3">
                <h4 className="text-xs font-bold text-white">
                  {outPlayer
                    ? `Ersätt ${outPlayer.webName} (${POSITION_SHORT[outPlayer.position]}) i Omg ${activePlannerStep.event}`
                    : `Planerade byten (${transfers.length})`}
                </h4>

                {outPlayer ? (
                  <div className="space-y-2.5">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="search"
                        value={inSearch}
                        onChange={(e) => setInSearch(e.target.value)}
                        placeholder={`Sök ersättare (${POSITION_SHORT[outPlayer.position]})...`}
                        className="w-full rounded-xl border border-[#244075] bg-[#060f21] pl-8 pr-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      {replacementCandidates.map(({ player: cand, affordable, xp5 }) => {
                        const tm = teamById.get(cand.teamId);
                        return (
                          <button
                            key={cand.id}
                            type="button"
                            onClick={() => {
                              saveTransfers([
                                ...transfers,
                                {
                                  id: `${Date.now()}-${cand.id}`,
                                  event: activePlannerStep.event,
                                  outId: outPlayer.id,
                                  inId: cand.id,
                                },
                              ]);
                              setOutId(null);
                              setInSearch('');
                            }}
                            className="w-full flex items-center justify-between gap-2 rounded-xl border border-[#1b325c] bg-[#060f21] px-3 py-2 text-xs hover:border-emerald-400/50 transition-colors"
                          >
                            <div className="min-w-0 text-left">
                              <div className="font-bold text-white truncate">
                                {cand.webName}{' '}
                                <span className="font-normal text-slate-400">{tm?.shortName}</span>
                              </div>
                              <div className="text-[10px] text-slate-400">
                                Form {formatNumber(cand.form, 1)} • {formatNumber(xp5, 1)} xP ({referenceEvents.length} omg)
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 tabular-nums">
                              <span className={`font-bold ${affordable ? 'text-emerald-300' : 'text-rose-400'}`}>
                                {formatPrice(cand.nowCost)}
                              </span>
                              <Plus className="h-3.5 w-3.5 text-amber-400" />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : transfers.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">
                    Tryck på en spelare i din trupp till vänster för att planera ett byte i Omg{' '}
                    {activePlannerStep.event}.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {transfers.map((tr) => {
                      const pOut = playerById.get(tr.outId);
                      const pIn = playerById.get(tr.inId);
                      return (
                        <div
                          key={tr.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#1b325c] bg-[#060f21] px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 mr-2">
                              O{tr.event}
                            </span>
                            <span className="text-rose-300 font-semibold">{pOut?.webName}</span>
                            <span className="text-slate-500 mx-1.5">→</span>
                            <span className="text-emerald-300 font-bold">{pIn?.webName}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => saveTransfers(transfers.filter((x) => x.id !== tr.id))}
                            aria-label="Ta bort byte"
                            className="text-slate-400 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}

      {/* 3b. FRIKORT / DRAFT BUILDER (100 MKR) */}
      {subTab === 'draft' && (
        <Suspense
          fallback={
            <div className="flex items-center justify-center gap-2 py-16 text-xs text-amber-300">
              <Loader2 className="h-4 w-4 animate-spin" /> Laddar Frikortsbyggare...
            </div>
          }
        >
          <DraftBuilderPanel
            seasonId={seasonId}
            players={players}
            teams={teams}
            fixtures={fixtures}
            events={events}
            nextEvent={nextEvent}
            onOpenPlayer={onOpenPlayer}
          />
        </Suspense>
      )}

      {/* 3c. DREAM TEAM (OMG 1-30) */}
      {subTab === 'dreamteam' && (
        <Suspense
          fallback={
            <div className="flex items-center justify-center gap-2 py-16 text-xs text-amber-300">
              <Loader2 className="h-4 w-4 animate-spin" /> Laddar Drömelva...
            </div>
          }
        >
          <DreamTeamPanel
            players={players}
            teams={teams}
            currentEvent={currentEvent}
            playerGwPath={playerGwPath}
            managerEventsPath={managerEventsPath}
            squadIds={squadIds}
            onOpenPlayer={onOpenPlayer}
          />
        </Suspense>
      )}

      {/* 3c2. TRENDRADAR (HOT vs COLD) */}
      {subTab === 'trends' && (
        <Suspense
          fallback={
            <div className="flex items-center justify-center gap-2 py-16 text-xs text-amber-300">
              <Loader2 className="h-4 w-4 animate-spin" /> Laddar Trendradar...
            </div>
          }
        >
          <TrendRadarPanel
            players={players}
            teams={teams}
            playerGwPath={playerGwPath}
            squadIds={squadIds}
            watchlistIds={watchlistIds}
            onToggleSquad={onToggleSquad}
            onToggleWatchlist={onToggleWatchlist}
            onOpenPlayer={onOpenPlayer}
          />
        </Suspense>
      )}

      {/* 3d. BUDGET ENABLERS */}
      {subTab === 'budget' && (
        <Suspense
          fallback={
            <div className="flex items-center justify-center gap-2 py-16 text-xs text-amber-300">
              <Loader2 className="h-4 w-4 animate-spin" /> Laddar Budget-enablers...
            </div>
          }
        >
          <BudgetEnablersPanel
            players={players}
            teams={teams}
            squadIds={squadIds}
            watchlistIds={watchlistIds}
            onToggleSquad={onToggleSquad}
            onToggleWatchlist={onToggleWatchlist}
            onOpenPlayer={onOpenPlayer}
          />
        </Suspense>
      )}

      {/* 4. DIFFERENTIALS ("GULDKORN") */}
      {subTab === 'differentials' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-3.5 flex flex-wrap items-center gap-2.5 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-white mr-auto">
              <Gem className="h-4 w-4 text-amber-400" />
              <span>Guldkorn (Differentials)</span>
            </div>
            <select
              aria-label="Max ägarskap"
              value={diffMaxOwn}
              onChange={(e) => setDiffMaxOwn(Number(e.target.value))}
              className="h-8 rounded-lg border border-[#244075] bg-[#060f21] px-2 text-xs font-semibold text-white"
            >
              <option value={5}>&lt; 5 % ägarskap</option>
              <option value={10}>&lt; 10 % ägarskap</option>
              <option value={15}>&lt; 15 % ägarskap</option>
            </select>
            <select
              aria-label="Position"
              value={String(diffPos)}
              onChange={(e) =>
                setDiffPos(e.target.value === 'all' ? 'all' : (Number(e.target.value) as PositionId))
              }
              className="h-8 rounded-lg border border-[#244075] bg-[#060f21] px-2 text-xs font-semibold text-white"
            >
              <option value="all">Alla pos</option>
              <option value="1">MV</option>
              <option value="2">FÖR</option>
              <option value="3">MIT</option>
              <option value="4">ANF</option>
            </select>
            <select
              aria-label="Maxpris"
              value={diffMaxPrice}
              onChange={(e) => setDiffMaxPrice(Number(e.target.value))}
              className="h-8 rounded-lg border border-[#244075] bg-[#060f21] px-2 text-xs font-semibold text-white"
            >
              <option value={6}>≤ 6,0 Mkr</option>
              <option value={8}>≤ 8,0 Mkr</option>
              <option value={10}>≤ 10,0 Mkr</option>
              <option value={14}>Alla priser</option>
            </select>
          </div>

          <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] divide-y divide-[#1b325c]/60 overflow-hidden">
            {differentials.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Inga guldkorn matchade filtren – höj max ägarskap eller maxpris.
              </div>
            ) : (
              differentials.map(({ player: p, xp5, fdr5, p90 }) => {
                const tm = teamById.get(p.teamId);
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs hover:bg-[#132952]/50"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`rounded border px-1 py-0.5 text-[9px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}>
                          {POSITION_SHORT[p.position]}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenPlayer(p.id)}
                          className="font-bold text-white hover:text-amber-300 truncate"
                        >
                          {p.webName}
                        </button>
                        <span className="text-slate-400">{tm?.shortName}</span>
                        <span className="rounded-full bg-amber-400/15 border border-amber-400/35 px-1.5 py-0.2 text-[10px] font-bold text-amber-300 tabular-nums">
                          {formatNumber(p.selectedByPercent, 1)}% äg
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                        {formatPrice(p.nowCost)} • Form {formatNumber(p.form, 1)} • {formatNumber(p90, 1)} p/90 • FDR {formatNumber(fdr5, 1)} •{' '}
                        <strong className="text-emerald-300">{formatNumber(xp5, 1)} xP</strong>
                      </div>
                    </div>
                    <TrackActions
                      inSquad={squadIds.has(p.id)}
                      inWatchlist={watchlistIds.has(p.id)}
                      onToggleSquad={() => onToggleSquad(p.id)}
                      onToggleWatchlist={() => onToggleWatchlist(p.id)}
                    />
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 5. INJURIES & FLAGS FEED */}
      {subTab === 'injuries' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <Sparkles className="h-4 w-4 text-rose-400" />
              <span>Skador, avstängningar &amp; osäkra ({flaggedPlayers.length})</span>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {(
                [
                  ['all', `Alla (${injuryCounts.total})`],
                  ['tracked', `Mina (${injuryCounts.tracked})`],
                  ['i', `Skadade (${injuryCounts.i})`],
                  ['d', `Tveksamma (${injuryCounts.d})`],
                  ['s', `Avstängda (${injuryCounts.s})`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setInjFilter(id)}
                  className={`rounded-lg px-2.5 py-1 font-bold transition-colors ${
                    injFilter === id
                      ? 'bg-amber-400 text-slate-950'
                      : 'border border-[#244075] bg-[#060f21] text-slate-300 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] divide-y divide-[#1b325c]/60 overflow-hidden">
            {flaggedPlayers.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Inga flaggade spelare i detta filter.
              </div>
            ) : (
              flaggedPlayers.map((p) => {
                const tm = teamById.get(p.teamId);
                return (
                  <div
                    key={p.id}
                    className="flex items-start justify-between gap-2 px-3.5 py-2.5 text-xs hover:bg-[#132952]/50"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`rounded border px-1 py-0.5 text-[9px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}>
                          {POSITION_SHORT[p.position]}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenPlayer(p.id)}
                          className="font-bold text-white hover:text-amber-300 truncate"
                        >
                          {p.webName}
                        </button>
                        <span className="text-slate-400">{tm?.shortName}</span>
                        <PlayerStatusBadge player={p} />
                        {(squadIds.has(p.id) || watchlistIds.has(p.id)) && (
                          <span className="rounded bg-amber-400/20 px-1.5 py-0.2 text-[9px] font-bold text-amber-300">
                            {squadIds.has(p.id) ? 'I din trupp' : 'Bevakad'}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {p.news || 'Statusflaggad i Fantasy Allsvenskan'} •{' '}
                        <span className="text-slate-300 tabular-nums">
                          {formatNumber(p.selectedByPercent, 1)}% äg • {formatPrice(p.nowCost)}
                        </span>
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
