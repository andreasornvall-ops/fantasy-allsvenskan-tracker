import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crown,
  Loader2,
  Lock,
  Repeat,
  Share2,
  Sparkles,
  Shield,
  Trophy,
  X,
} from 'lucide-react';
import type {
  Fixture,
  GameweekEvent,
  ManagerData,
  ManagerEventSnapshot,
  ManagerEventsData,
  ManagerPick,
  Player,
  PositionId,
  SquadEntry,
  Team,
} from '../types';
import {
  POSITION_SHORT,
  buildSeasonFixturesMatrix,
  formatNumber,
  formatPrice,
  getDifficultyBadgeClass,
} from '../utils/format';
import { PlayerStatusBadge } from './PlayerStatusBadge';
import { exportSquadAsPng } from '../utils/shareImage';
import { pickBestXI } from '../utils/analytics';

type PlannedChip = 'none' | '2capt' | 'pdbus' | 'wildcard' | 'uteam';

interface NextGwPlan {
  chip: PlannedChip;
  captainId: number | null;
  secondCaptainId: number | null;
  viceCaptainId: number | null;
}

const PLAN_OPTIONS: { id: PlannedChip; label: string; desc: string }[] = [
  { id: 'none', label: 'Inget chip', desc: 'Standardomgång' },
  { id: '2capt', label: 'Dubbla kaptener', desc: 'Välj 2 kaptener (×2 på båda)' },
  { id: 'pdbus', label: 'Parkera bussen', desc: 'Dubbla poäng på nollor & def. bonus' },
  { id: 'wildcard', label: 'Frikort', desc: 'Obegränsade fria byten' },
  { id: 'uteam', label: 'Lånelaget', desc: 'Tillfällig 1-omgångstrupp' },
];

const CHIP_NAME_SV: Record<string, string> = {
  wildcard: 'Frikort',
  pdbus: 'Parkera bussen',
  uteam: 'Lånelaget',
  '2capt': 'Dubbla kaptener',
  bboost: 'Bänkboost',
  freehit: 'Fribyten',
};

function readPlan(storageKey: string): NextGwPlan | null {
  try {
    const raw = localStorage.getItem(storageKey);
    return raw ? (JSON.parse(raw) as NextGwPlan) : null;
  } catch {
    return null;
  }
}

interface Props {
  seasonId: string;
  players: Player[];
  teams: Team[];
  fixtures: Fixture[];
  events: GameweekEvent[];
  currentEvent: number | null;
  nextEvent: number | null;
  manager: ManagerData | null;
  managerEvents: ManagerEventsData | null;
  loadingEvents?: boolean;
  selectedEvent: number | null;
  onSelectEvent: (event: number) => void;
  squad: SquadEntry[];
  onToggleBench: (playerId: number) => void;
}

export function SquadPitchView({
  seasonId,
  players,
  teams,
  fixtures,
  events,
  currentEvent,
  nextEvent,
  manager,
  managerEvents,
  loadingEvents = false,
  selectedEvent,
  onSelectEvent,
  squad,
  onToggleBench,
}: Props) {
  // Strictly check if there is an upcoming, non-finished gameweek to plan for
  const nextEventObj = useMemo(
    () => (nextEvent !== null ? events.find((e) => e.id === nextEvent) ?? null : null),
    [events, nextEvent],
  );
  const canPlanNextRound = Boolean(nextEvent !== null && (!nextEventObj || !nextEventObj.finished));

  const hasPastRound = Boolean(
    (manager && manager.picks.length > 0) || (currentEvent !== null && squad.length > 0),
  );

  const [mode, setMode] = useState<'past' | 'plan'>(() =>
    hasPastRound ? 'past' : canPlanNextRound ? 'plan' : 'past',
  );
  const [selectedPastPlayerId, setSelectedPastPlayerId] = useState<number | null>(null);
  const [selectedPlanPlayerId, setSelectedPlanPlayerId] = useState<number | null>(null);
  const [showOptimalXi, setShowOptimalXi] = useState(false);

  // If season changes and planning isn't allowed, force back to 'past'
  useEffect(() => {
    if (!canPlanNextRound && mode === 'plan') {
      setMode('past');
    }
  }, [canPlanNextRound, mode]);

  // Clear selected player details whenever user switches to another gameweek
  useEffect(() => {
    setSelectedPastPlayerId(null);
    setShowOptimalXi(false);
  }, [selectedEvent]);

  const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  // All available played gameweeks sorted ascending (e.g. [1, 2, ..., 30])
  const availableEvents = useMemo(() => {
    const nums = new Set<number>();
    if (managerEvents?.events) {
      for (const snap of Object.values(managerEvents.events)) {
        if (snap && snap.event > 0 && snap.picks.length > 0) {
          nums.add(snap.event);
        }
      }
    }
    if (manager?.currentEvent && manager.picks.length > 0) {
      nums.add(manager.currentEvent);
    }
    return Array.from(nums).sort((a, b) => a - b);
  }, [managerEvents, manager]);

  const latestAvailableEvent =
    availableEvents.length > 0
      ? availableEvents[availableEvents.length - 1]
      : (manager?.currentEvent ?? currentEvent ?? null);

  const activePastEvent = useMemo(() => {
    if (selectedEvent !== null && availableEvents.includes(selectedEvent)) {
      return selectedEvent;
    }
    return latestAvailableEvent;
  }, [selectedEvent, availableEvents, latestAvailableEvent]);

  const activeEventIndex =
    activePastEvent !== null ? availableEvents.indexOf(activePastEvent) : -1;

  const activeSnapshot = useMemo<ManagerEventSnapshot | null>(() => {
    if (activePastEvent !== null && managerEvents?.events) {
      const fromArchive = managerEvents.events[String(activePastEvent)];
      if (fromArchive && fromArchive.picks.length > 0) {
        return fromArchive;
      }
    }
    if (manager && manager.picks.length > 0) {
      const evNum = manager.currentEvent ?? currentEvent ?? 0;
      const histRow = manager.history.find((h) => h.event === evNum);
      return {
        event: evNum,
        points: histRow?.points ?? manager.eventPoints,
        totalPoints: histRow?.totalPoints ?? manager.overallPoints,
        eventRank: histRow?.eventRank ?? null,
        overallRank: histRow?.overallRank ?? manager.overallRank ?? null,
        pointsOnBench: histRow?.pointsOnBench ?? manager.pointsOnBench ?? 0,
        eventTransfers: histRow?.eventTransfers ?? 0,
        eventTransfersCost: histRow?.eventTransfersCost ?? 0,
        bank: histRow?.bank ?? manager.bank ?? 0,
        value: histRow?.value ?? manager.teamValue ?? 1000,
        activeChip: manager.activeChip ?? null,
        automaticSubs: manager.currentAutomaticSubs ?? [],
        picks: manager.picks,
      };
    }
    return null;
  }, [activePastEvent, managerEvents, manager, currentEvent]);

  // Fixtures for the upcoming round (used in Planner mode)
  const nextRoundFixtureByTeam = useMemo(() => {
    const map = new Map<number, { opponentShort: string; isHome: boolean; difficulty: number }>();
    if (!nextEvent) return map;
    const { byTeam } = buildSeasonFixturesMatrix(teams, fixtures, nextEvent);
    for (const [teamId, list] of byTeam) {
      const m = list.find((f) => f.event === nextEvent);
      if (m) {
        map.set(teamId, {
          opponentShort: m.opponentShort,
          isHome: m.isHome,
          difficulty: m.difficulty,
        });
      }
    }
    return map;
  }, [teams, fixtures, nextEvent]);

  // Used chips map from manager history
  const usedChipsByCode = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const c of manager?.chips ?? []) {
      const key = c.name.toLowerCase();
      const prev = map.get(key) ?? [];
      map.set(key, [...prev, c.event]);
    }
    return map;
  }, [manager]);

  // ---------- Next-GW Plan State (localStorage, only active when canPlanNextRound) ----------
  const planStorageKey = `fa_tracker_gw_plan_v1:${seasonId}:${nextEvent ?? 'none'}`;

  const defaultCaptainId = useMemo(() => {
    const fromManager = manager?.picks.find((p) => p.isCaptain)?.playerId;
    if (fromManager && squad.some((s) => s.playerId === fromManager && s.role === 'starter')) {
      return fromManager;
    }
    const starters = squad
      .filter((s) => s.role === 'starter')
      .map((s) => playerById.get(s.playerId))
      .filter((p): p is Player => Boolean(p))
      .sort((a, b) => b.form - a.form || b.totalPoints - a.totalPoints);
    return starters[0]?.id ?? null;
  }, [manager, squad, playerById]);

  const defaultViceCaptainId = useMemo(() => {
    const fromManager = manager?.picks.find((p) => p.isViceCaptain)?.playerId;
    if (
      fromManager &&
      fromManager !== defaultCaptainId &&
      squad.some((s) => s.playerId === fromManager && s.role === 'starter')
    ) {
      return fromManager;
    }
    const starters = squad
      .filter((s) => s.role === 'starter' && s.playerId !== defaultCaptainId)
      .map((s) => playerById.get(s.playerId))
      .filter((p): p is Player => Boolean(p))
      .sort((a, b) => b.form - a.form || b.totalPoints - a.totalPoints);
    return starters[0]?.id ?? null;
  }, [manager, squad, playerById, defaultCaptainId]);

  const [plan, setPlan] = useState<NextGwPlan>(() => {
    const saved = readPlan(planStorageKey);
    return (
      saved ?? {
        chip: 'none',
        captainId: defaultCaptainId,
        secondCaptainId: null,
        viceCaptainId: defaultViceCaptainId,
      }
    );
  });

  useEffect(() => {
    const saved = readPlan(planStorageKey);
    setPlan(
      saved ?? {
        chip: 'none',
        captainId: defaultCaptainId,
        secondCaptainId: null,
        viceCaptainId: defaultViceCaptainId,
      },
    );
    setSelectedPlanPlayerId(null);
    setSelectedPastPlayerId(null);
  }, [planStorageKey, defaultCaptainId, defaultViceCaptainId]);

  const updatePlan = (updater: (prev: NextGwPlan) => NextGwPlan) => {
    if (!canPlanNextRound) return;
    setPlan((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(planStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  // ---------- Build Past-Round Lineup (Read-only, supports any archived gameweek) ----------
  const pastLineup = useMemo(() => {
    if (activeSnapshot && activeSnapshot.picks.length > 0) {
      return activeSnapshot.picks.map((pick) => {
        const found = playerById.get(pick.playerId);
        if (found) return { player: found, pick };
        // Graceful fallback if a historical player is no longer in the bootstrap list
        const fallbackPos: PositionId =
          pick.slot === 1 || pick.slot === 12
            ? 1
            : pick.slot <= 5
              ? 2
              : pick.slot <= 9
                ? 3
                : 4;
        const placeholder: Player = {
          id: pick.playerId,
          webName: `#${pick.playerId}`,
          firstName: 'Spelare',
          secondName: `#${pick.playerId}`,
          teamId: 0,
          position: fallbackPos,
          nowCost: 0,
          costChangeStart: 0,
          costChangeEvent: 0,
          form: 0,
          pointsPerGame: 0,
          totalPoints: pick.eventStats?.totalPoints ?? 0,
          eventPoints: pick.eventStats?.totalPoints ?? 0,
          selectedByPercent: 0,
          minutes: pick.eventStats?.minutes ?? 0,
          goalsScored: pick.eventStats?.goalsScored ?? 0,
          assists: pick.eventStats?.assists ?? 0,
          cleanSheets: pick.eventStats?.cleanSheets ?? 0,
          goalsConceded: pick.eventStats?.goalsConceded ?? 0,
          saves: pick.eventStats?.saves ?? 0,
          bonus: 0,
          yellowCards: pick.eventStats?.yellowCards ?? 0,
          redCards: pick.eventStats?.redCards ?? 0,
          transfersInEvent: 0,
          transfersOutEvent: 0,
          netTransfersEvent: 0,
          status: 'u',
          chanceOfPlayingNextRound: null,
          news: '',
          valueSeason: 0,
          momentumScore: 0,
          momentumDirection: 'stable',
          momentumProgress: 0,
        };
        return { player: placeholder, pick };
      });
    }
    // Fallback to user's squad with player.eventPoints (e.g. Demo season)
    return squad
      .map((entry, idx) => {
        const player = playerById.get(entry.playerId);
        if (!player) return null;
        const isCap = entry.role === 'starter' && entry.playerId === defaultCaptainId;
        const isVc = entry.role === 'starter' && entry.playerId === defaultViceCaptainId;
        const mult = entry.role === 'bench' ? 0 : isCap ? 2 : 1;
        const pick: ManagerPick = {
          playerId: player.id,
          slot: idx + 1,
          multiplier: mult,
          isCaptain: isCap,
          isViceCaptain: isVc,
          role: entry.role,
          eventStats: {
            minutes: player.eventPoints > 0 ? 90 : 0,
            goalsScored: 0,
            assists: 0,
            cleanSheets: 0,
            goalsConceded: 0,
            saves: 0,
            attackingBonus: 0,
            defendingBonus: 0,
            yellowCards: 0,
            redCards: 0,
            penaltiesSaved: 0,
            penaltiesMissed: 0,
            ownGoals: 0,
            totalPoints: player.eventPoints,
            appliedPoints: player.eventPoints * (mult > 0 ? mult : 1),
            played: player.eventPoints > 0,
          },
        };
        return { player, pick };
      })
      .filter((x): x is { player: Player; pick: ManagerPick } => x !== null);
  }, [activeSnapshot, squad, playerById, defaultCaptainId, defaultViceCaptainId]);

  const pastStarters = useMemo(
    () => pastLineup.filter((x) => x.pick.role === 'starter'),
    [pastLineup],
  );
  const pastBench = useMemo(
    () => pastLineup.filter((x) => x.pick.role === 'bench'),
    [pastLineup],
  );

  const subbedInIds = useMemo(
    () => new Set((activeSnapshot?.automaticSubs ?? []).map((s) => s.elementIn)),
    [activeSnapshot],
  );
  const subbedOutIds = useMemo(
    () => new Set((activeSnapshot?.automaticSubs ?? []).map((s) => s.elementOut)),
    [activeSnapshot],
  );

  const pastTotalPoints =
    activeSnapshot?.points ??
    pastStarters.reduce(
      (sum, x) => sum + (x.pick.eventStats?.appliedPoints ?? x.player.eventPoints),
      0,
    );
  const pastBenchPoints =
    activeSnapshot?.pointsOnBench ??
    pastBench.reduce(
      (sum, x) => sum + (x.pick.eventStats?.totalPoints ?? x.player.eventPoints),
      0,
    );
  const pastActiveChip = activeSnapshot?.activeChip ?? null;

  // Optimal XI ("Tänk om...") from the exact 15-man squad in this round (computed only when toggled)
  const optimalXi = useMemo(() => {
    if (!showOptimalXi || pastLineup.length < 11) return null;
    const rawById = new Map<number, number>();
    for (const x of pastLineup) {
      rawById.set(x.player.id, x.pick.eventStats?.totalPoints ?? x.player.eventPoints);
    }
    const xi = pickBestXI(
      pastLineup.map((x) => x.player),
      (p) => rawById.get(p.id) ?? 0,
    );
    const capPlayer = xi.captainId ? playerById.get(xi.captainId) ?? null : null;
    const capRaw = xi.captainId ? (rawById.get(xi.captainId) ?? 0) : 0;
    const optimalTotal = xi.total + capRaw;
    const actualStarterIds = new Set(pastStarters.map((x) => x.player.id));
    const shouldStart = pastBench.filter((x) => xi.ids.has(x.player.id));
    const shouldBench = pastStarters.filter((x) => !xi.ids.has(x.player.id));
    return {
      ids: xi.ids,
      optimalTotal,
      delta: Math.max(0, optimalTotal - pastTotalPoints),
      capPlayer,
      capRaw,
      shouldStart,
      shouldBench,
      actualStarterIds,
    };
  }, [showOptimalXi, pastLineup, pastStarters, pastBench, pastTotalPoints, playerById]);

  // ---------- Build Planned Next-Round Lineup ----------
  const plannedLineup = useMemo(() => {
    return squad
      .map((entry) => {
        const player = playerById.get(entry.playerId);
        return player ? { entry, player } : null;
      })
      .filter((x): x is { entry: SquadEntry; player: Player } => x !== null);
  }, [squad, playerById]);

  const planStarters = useMemo(
    () => plannedLineup.filter((x) => x.entry.role === 'starter'),
    [plannedLineup],
  );
  const planBench = useMemo(
    () => plannedLineup.filter((x) => x.entry.role === 'bench'),
    [plannedLineup],
  );

  const formationLabel = (list: { player: Player }[]) => {
    const d = list.filter((x) => x.player.position === 2).length;
    const m = list.filter((x) => x.player.position === 3).length;
    const f = list.filter((x) => x.player.position === 4).length;
    return `${d}-${m}-${f}`;
  };

  const renderEventStatPills = (pick: ManagerPick) => {
    const st = pick.eventStats;
    if (!st) return null;
    const chips: { text: string; cls: string }[] = [];
    if (st.goalsScored > 0)
      chips.push({ text: `⚽${st.goalsScored}`, cls: 'bg-emerald-500/25 text-emerald-200' });
    if (st.assists > 0)
      chips.push({ text: `A${st.assists}`, cls: 'bg-sky-500/25 text-sky-200' });
    if (st.cleanSheets > 0)
      chips.push({ text: 'CS', cls: 'bg-teal-500/25 text-teal-200' });
    if (st.attackingBonus + st.defendingBonus > 0)
      chips.push({
        text: `+${st.attackingBonus + st.defendingBonus}B`,
        cls: 'bg-amber-500/25 text-amber-200',
      });
    if (st.saves >= 3)
      chips.push({ text: `R${st.saves}`, cls: 'bg-indigo-500/25 text-indigo-200' });
    if (st.yellowCards > 0)
      chips.push({ text: 'G', cls: 'bg-yellow-400/25 text-yellow-200' });
    if (st.redCards > 0)
      chips.push({ text: 'RÖD', cls: 'bg-rose-500/35 text-rose-200' });

    if (chips.length === 0) {
      return (
        <span className="text-[9px] text-slate-400">
          {st.minutes > 0 ? `${st.minutes}'` : 'Ej spel'}
        </span>
      );
    }

    return (
      <div className="flex items-center justify-center gap-0.5 flex-wrap">
        {chips.slice(0, 3).map((c, idx) => (
          <span
            key={idx}
            className={`rounded px-1 py-0.2 text-[9px] font-bold leading-tight ${c.cls}`}
          >
            {c.text}
          </span>
        ))}
      </div>
    );
  };

  const pointsBadgeClass = (pts: number, played: boolean) => {
    if (!played) return 'bg-slate-800 text-slate-400 border-slate-700';
    if (pts >= 8) return 'bg-emerald-500 text-slate-950 border-emerald-300';
    if (pts >= 5) return 'bg-emerald-500/25 text-emerald-200 border-emerald-500/50';
    if (pts >= 2) return 'bg-slate-800 text-white border-slate-600';
    return 'bg-rose-500/25 text-rose-200 border-rose-500/40';
  };

  const selectedPastEntry = useMemo(
    () => pastLineup.find((x) => x.player.id === selectedPastPlayerId) ?? null,
    [pastLineup, selectedPastPlayerId],
  );

  const selectedPlanEntry = useMemo(
    () => plannedLineup.find((x) => x.player.id === selectedPlanPlayerId) ?? null,
    [plannedLineup, selectedPlanPlayerId],
  );

  const pastEventLabel = activePastEvent ?? manager?.currentEvent ?? currentEvent;

  const canGoPrev = activeEventIndex > 0;
  const canGoNext = activeEventIndex !== -1 && activeEventIndex < availableEvents.length - 1;
  const handlePrevEvent = () => {
    if (canGoPrev) onSelectEvent(availableEvents[activeEventIndex - 1]);
  };
  const handleNextEvent = () => {
    if (canGoNext) onSelectEvent(availableEvents[activeEventIndex + 1]);
  };

  return (
    <section className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] overflow-hidden">
      {/* Mode Switcher Bar: Senaste omgången (Poäng) vs Planera nästa omgång */}
      <div className="border-b border-[#1b325c] bg-[#0a1730] p-3 sm:px-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-2 sm:inline-flex gap-1 rounded-xl border border-[#1b325c] bg-[#060f21] p-1">
          <button
            type="button"
            onClick={() => setMode('past')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
              mode === 'past'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Trophy className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {pastEventLabel ? `Omg ${pastEventLabel} (Poäng)` : 'Senaste omgång'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (canPlanNextRound) setMode('plan');
            }}
            disabled={!canPlanNextRound}
            title={
              canPlanNextRound
                ? `Planera startelva, kaptener och chip inför Omgång ${nextEvent}`
                : 'Det går inte att planera kaptener eller chips för en omgång som redan passerat.'
            }
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
              mode === 'plan'
                ? 'bg-amber-400 text-slate-950'
                : canPlanNextRound
                  ? 'text-slate-300 hover:text-white'
                  : 'text-slate-500 cursor-not-allowed opacity-70'
            }`}
          >
            {canPlanNextRound ? (
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Lock className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="truncate">
              {canPlanNextRound ? `Planera Omg ${nextEvent}` : 'Planera (låst)'}
            </span>
          </button>
        </div>

        {/* Right-side summary pill */}
        {mode === 'past' ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-300">
              <Lock className="h-3 w-3 text-slate-400" />
              Spelad omgång
            </span>
            <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-1 font-extrabold text-emerald-300 tabular-nums">
              {pastTotalPoints} p
            </span>
            {activeSnapshot && activeSnapshot.eventTransfersCost > 0 && (
              <span className="rounded-full bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-[11px] font-bold text-rose-300 tabular-nums">
                −{activeSnapshot.eventTransfersCost} p byten
              </span>
            )}
            <span className="text-[11px] text-slate-400 tabular-nums">
              Bänk: {pastBenchPoints} p
            </span>
            {pastActiveChip && (
              <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2.5 py-1 text-[11px] font-bold text-amber-300">
                Chip: {CHIP_NAME_SV[pastActiveChip.toLowerCase()] ?? pastActiveChip}
              </span>
            )}
            {pastLineup.length >= 11 && (
              <button
                type="button"
                onClick={() => setShowOptimalXi((v) => !v)}
                title="Visa maximal poäng ur din egen 15-mannatrupp denna omgång"
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  showOptimalXi
                    ? 'border-amber-400 bg-amber-400 text-slate-950'
                    : 'border-[#244075] bg-[#060f21] text-slate-200 hover:border-amber-400/50 hover:text-amber-300'
                }`}
              >
                <Sparkles className="h-3 w-3" />
                <span>Optimal elva</span>
              </button>
            )}
            {pastLineup.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  void exportSquadAsPng({
                    teamName: manager?.teamName ?? 'Min Trupp',
                    event: pastEventLabel,
                    totalPoints: pastTotalPoints,
                    benchPoints: pastBenchPoints,
                    chipLabel: pastActiveChip
                      ? (CHIP_NAME_SV[pastActiveChip.toLowerCase()] ?? pastActiveChip)
                      : null,
                    starters: pastStarters.map(({ player, pick }) => ({
                      name: player.webName,
                      teamShort: teamById.get(player.teamId)?.shortName ?? 'LAG',
                      position: player.position,
                      points: pick.eventStats?.appliedPoints ?? player.eventPoints,
                      isCaptain: pick.isCaptain,
                      isViceCaptain: pick.isViceCaptain,
                      multiplier: pick.multiplier,
                    })),
                    bench: pastBench.map(({ player, pick }) => ({
                      name: player.webName,
                      teamShort: teamById.get(player.teamId)?.shortName ?? 'LAG',
                      position: player.position,
                      points: pick.eventStats?.totalPoints ?? player.eventPoints,
                    })),
                  })
                }
                title="Spara eller dela din laguppställning som bild (PNG)"
                className="inline-flex items-center gap-1 rounded-full border border-[#244075] bg-[#060f21] px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-amber-400/50 hover:text-amber-300 transition-colors"
              >
                <Share2 className="h-3 w-3" />
                <span>Dela</span>
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-emerald-500/15 border border-emerald-500/40 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
              Formation {formationLabel(planStarters)}
            </span>
            {plan.chip !== 'none' && (
              <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2.5 py-1 text-[11px] font-bold text-amber-300">
                Aktivt chip: {PLAN_OPTIONS.find((o) => o.id === plan.chip)?.label}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Notice when no upcoming round exists (passed season) */}
      {!canPlanNextRound && (
        <div className="border-b border-slate-800/80 bg-slate-950/60 px-3.5 sm:px-4 py-2 text-[11px] text-slate-400 flex items-center gap-2">
          <Lock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <span>
            Säsongen är avslutad (inga kommande omgångar kvar). Planering med kaptener &amp; chips
            aktiveras automatiskt för nästa kommande omgång och är låst för passerade omgångar.
          </span>
        </div>
      )}

      {/* ==================== MODE 1: PAST ROUND (READ-ONLY PERFORMANCE PITCH) ==================== */}
      {mode === 'past' && (
        <div className="p-3 sm:p-4 space-y-4">
          {/* Gameweek Navigator (browse back across all played gameweeks) */}
          {(availableEvents.length > 1 || loadingEvents) && (
            <div className="rounded-xl border border-[#1b325c] bg-[#0a1730] p-2.5 sm:px-3.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePrevEvent}
                  disabled={!canGoPrev}
                  aria-label="Föregående omgång"
                  title="Föregående omgång"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#1b325c] bg-[#060f21] text-slate-200 hover:border-amber-400/50 hover:text-white disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <select
                  aria-label="Välj omgång"
                  value={activePastEvent ?? ''}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    if (Number.isFinite(num) && num > 0) onSelectEvent(num);
                  }}
                  className="flex-1 sm:flex-none sm:min-w-[230px] h-9 rounded-lg border border-[#1b325c] bg-[#060f21] px-2.5 text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
                >
                  {[...availableEvents].reverse().map((ev) => {
                    const snap = managerEvents?.events[String(ev)];
                    const chipLabel = snap?.activeChip
                      ? ` • ${CHIP_NAME_SV[snap.activeChip.toLowerCase()] ?? snap.activeChip}`
                      : '';
                    const ptsLabel = snap ? ` • ${snap.points} p` : '';
                    return (
                      <option key={ev} value={ev}>
                        Omgång {ev}
                        {ptsLabel}
                        {chipLabel}
                      </option>
                    );
                  })}
                </select>

                <button
                  type="button"
                  onClick={handleNextEvent}
                  disabled={!canGoNext}
                  aria-label="Nästa omgång"
                  title="Nästa omgång"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#1b325c] bg-[#060f21] text-slate-200 hover:border-amber-400/50 hover:text-white disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>

                {latestAvailableEvent !== null && activePastEvent !== latestAvailableEvent && (
                  <button
                    type="button"
                    onClick={() => onSelectEvent(latestAvailableEvent)}
                    className="h-9 shrink-0 rounded-lg border border-amber-400/40 bg-amber-400/15 px-2.5 text-[11px] font-bold text-amber-300 hover:bg-amber-400/25 transition-colors"
                  >
                    Senaste
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300 tabular-nums">
                {loadingEvents ? (
                  <span className="inline-flex items-center gap-1.5 text-amber-300">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Laddar alla omgångar...
                  </span>
                ) : (
                  activeSnapshot && (
                    <>
                      {activeSnapshot.eventRank && (
                        <span>
                          Omg.rank:{' '}
                          <strong className="text-white">
                            #{formatNumber(activeSnapshot.eventRank)}
                          </strong>
                        </span>
                      )}
                      {activeSnapshot.overallRank && (
                        <span>
                          Totalt:{' '}
                          <strong className="text-emerald-300">
                            #{formatNumber(activeSnapshot.overallRank)}
                          </strong>
                        </span>
                      )}
                      <span>
                        Byten:{' '}
                        <strong className="text-white">{activeSnapshot.eventTransfers}</strong>
                        {activeSnapshot.eventTransfersCost > 0 && (
                          <span className="text-rose-400 ml-0.5">
                            (−{activeSnapshot.eventTransfersCost})
                          </span>
                        )}
                      </span>
                      <span>
                        Lagvärde:{' '}
                        <strong className="text-white">{formatPrice(activeSnapshot.value)}</strong>
                      </span>
                    </>
                  )
                )}
              </div>
            </div>
          )}

          {pastLineup.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700 p-8 text-center text-sm text-slate-400">
              Ingen spelad trupp att visa ännu. Lägg till spelare eller synka ditt lag nedan.
            </div>
          ) : (
            <>
              {/* Optimal XI ("Tänk om...") Analysis Banner */}
              {optimalXi && (
                <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-amber-300 flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5" />
                      Optimal elva ur din 15-mannatrupp (Omg {pastEventLabel})
                    </span>
                    <span className="font-extrabold text-white tabular-nums">
                      Max: {optimalXi.optimalTotal} p{' '}
                      {optimalXi.delta > 0 ? (
                        <span className="text-amber-300">(+{optimalXi.delta} p kvar)</span>
                      ) : (
                        <span className="text-emerald-300">(Perfekt uttagning!)</span>
                      )}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-200 flex flex-wrap gap-x-4 gap-y-1">
                    {optimalXi.capPlayer && (
                      <span>
                        Optimal kapten:{' '}
                        <strong className="text-amber-300">
                          {optimalXi.capPlayer.webName} ({optimalXi.capRaw * 2} p)
                        </strong>
                      </span>
                    )}
                    {optimalXi.shouldStart.length > 0 && (
                      <span>
                        Borde startat:{' '}
                        <strong className="text-emerald-300">
                          {optimalXi.shouldStart
                            .map(
                              (x) =>
                                `${x.player.webName} (${x.pick.eventStats?.totalPoints ?? x.player.eventPoints} p)`,
                            )
                            .join(', ')}
                        </strong>
                      </span>
                    )}
                    {optimalXi.shouldBench.length > 0 && (
                      <span>
                        Borde bänkats:{' '}
                        <strong className="text-rose-300">
                          {optimalXi.shouldBench
                            .map(
                              (x) =>
                                `${x.player.webName} (${x.pick.eventStats?.totalPoints ?? x.player.eventPoints} p)`,
                            )
                            .join(', ')}
                        </strong>
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Tactical Football Pitch */}
              <div className="relative rounded-2xl border border-emerald-500/30 bg-gradient-to-b from-emerald-950/80 via-[#0d2d22] to-emerald-950/85 p-2.5 sm:p-4 space-y-3 sm:space-y-4 overflow-hidden">
                {/* Subtle pitch markings */}
                <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-emerald-400/15" />
                <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-24 w-24 rounded-full border border-emerald-400/15" />

                {([1, 2, 3, 4] as PositionId[]).map((pos) => {
                  const row = pastStarters.filter((x) => x.player.position === pos);
                  if (row.length === 0) return null;
                  return (
                    <div
                      key={pos}
                      className="relative z-10 flex items-stretch justify-center gap-1.5 sm:gap-3 flex-wrap"
                    >
                      {row.map(({ player, pick }) => {
                        const team = teamById.get(player.teamId);
                        const pts = pick.eventStats?.appliedPoints ?? player.eventPoints;
                        const played = pick.eventStats?.played ?? player.eventPoints > 0;
                        const isSelected = selectedPastPlayerId === player.id;
                        return (
                          <button
                            key={player.id}
                            type="button"
                            onClick={() =>
                              setSelectedPastPlayerId(isSelected ? null : player.id)
                            }
                            className={`relative flex flex-col items-center justify-between rounded-xl border p-1.5 sm:p-2 w-[78px] sm:w-[116px] text-center transition-all ${
                              isSelected
                                ? 'border-amber-400 bg-slate-900 shadow-lg shadow-amber-500/20 scale-[1.03]'
                                : 'border-emerald-500/25 bg-slate-950/85 hover:border-emerald-400/60'
                            }`}
                          >
                            {/* Captain / Vice-captain pill */}
                            {pick.isCaptain && (
                              <span
                                title={`Kapten (×${pick.multiplier})`}
                                className="absolute -top-1.5 -right-1.5 flex h-5 min-w-[20px] px-1 items-center justify-center rounded-full bg-amber-400 text-[10px] font-black text-slate-950 shadow"
                              >
                                {pick.multiplier > 2 ? `C×${pick.multiplier}` : 'C'}
                              </span>
                            )}
                            {pick.isViceCaptain && (
                              <span
                                title={
                                  pick.multiplier > 1
                                    ? `Vicekapten aktiv (×${pick.multiplier})`
                                    : 'Vicekapten'
                                }
                                className={`absolute -top-1.5 -right-1.5 flex h-5 min-w-[20px] px-1 items-center justify-center rounded-full text-[9px] font-black text-slate-950 shadow ${
                                  pick.multiplier > 1 ? 'bg-amber-400' : 'bg-slate-300'
                                }`}
                              >
                                {pick.multiplier > 1 ? `VC×${pick.multiplier}` : 'VC'}
                              </span>
                            )}
                            {subbedInIds.has(player.id) && (
                              <span
                                title="Inbytt automatiskt från bänken"
                                className="absolute -top-1.5 -left-1.5 flex h-4 px-1 items-center justify-center rounded-full bg-emerald-400 text-[8px] font-black text-slate-950 shadow"
                              >
                                IN
                              </span>
                            )}

                            <span className="text-[9px] sm:text-[10px] font-bold text-emerald-300/80 uppercase">
                              {team?.shortName}
                            </span>

                            <span className="w-full truncate text-[11px] sm:text-xs font-bold text-white mt-0.5">
                              {player.webName}
                            </span>

                            <span
                              className={`mt-1 inline-flex items-center justify-center rounded-lg border px-2 py-0.5 text-xs sm:text-sm font-extrabold tabular-nums ${pointsBadgeClass(pts, played)}`}
                            >
                              {pts} p
                            </span>

                            <div className="mt-1 min-h-[14px]">{renderEventStatPills(pick)}</div>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>

              {/* Selected Player Breakdown Popover */}
              {selectedPastEntry && (
                <div className="rounded-xl border border-amber-500/35 bg-slate-950/90 p-3.5 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-white">
                        {selectedPastEntry.player.firstName} {selectedPastEntry.player.secondName}
                      </span>
                      <span className="text-slate-400">
                        {teamById.get(selectedPastEntry.player.teamId)?.name}
                      </span>
                      {selectedPastEntry.pick.isCaptain && (
                        <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                          Kapten ×{selectedPastEntry.pick.multiplier}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPastPlayerId(null)}
                      aria-label="Stäng spelardetaljer"
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {selectedPastEntry.pick.eventStats && (
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center tabular-nums">
                      <div className="rounded-lg bg-slate-900 p-2">
                        <div className="text-[10px] text-slate-400">Poäng</div>
                        <div className="font-extrabold text-emerald-300">
                          {selectedPastEntry.pick.eventStats.appliedPoints} p
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900 p-2">
                        <div className="text-[10px] text-slate-400">Minuter</div>
                        <div className="font-bold text-white">
                          {selectedPastEntry.pick.eventStats.minutes}&apos;
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900 p-2">
                        <div className="text-[10px] text-slate-400">Mål / Assist</div>
                        <div className="font-bold text-white">
                          {selectedPastEntry.pick.eventStats.goalsScored} /{' '}
                          {selectedPastEntry.pick.eventStats.assists}
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900 p-2">
                        <div className="text-[10px] text-slate-400">Off / Def B</div>
                        <div className="font-bold text-amber-300">
                          {selectedPastEntry.pick.eventStats.attackingBonus} /{' '}
                          {selectedPastEntry.pick.eventStats.defendingBonus}
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900 p-2">
                        <div className="text-[10px] text-slate-400">Nolla / Räddn.</div>
                        <div className="font-bold text-sky-300">
                          {selectedPastEntry.pick.eventStats.cleanSheets > 0 ? 'Ja' : 'Nej'} /{' '}
                          {selectedPastEntry.pick.eventStats.saves}
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900 p-2">
                        <div className="text-[10px] text-slate-400">Gula / Röda</div>
                        <div className="font-bold text-slate-200">
                          {selectedPastEntry.pick.eventStats.yellowCards} /{' '}
                          {selectedPastEntry.pick.eventStats.redCards}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Automatic Substitutions Notice */}
              {activeSnapshot && activeSnapshot.automaticSubs.length > 0 && (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200 flex items-center gap-2 flex-wrap">
                  <Repeat className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span className="font-bold">Auto-byten:</span>
                  {activeSnapshot.automaticSubs.map((sub, idx) => {
                    const pIn = playerById.get(sub.elementIn)?.webName ?? `#${sub.elementIn}`;
                    const pOut = playerById.get(sub.elementOut)?.webName ?? `#${sub.elementOut}`;
                    return (
                      <span
                        key={`${sub.elementIn}-${sub.elementOut}-${idx}`}
                        className="rounded-md bg-slate-950/70 border border-emerald-500/30 px-2 py-0.5 font-semibold"
                      >
                        <span className="text-emerald-300">↑ {pIn}</span>
                        <span className="text-slate-400 mx-1">för</span>
                        <span className="text-rose-300">↓ {pOut}</span>
                      </span>
                    );
                  })}
                </div>
              )}

              {/* Bench Row (Past Round) */}
              {pastBench.length > 0 && (
                <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold uppercase tracking-wider text-slate-400">
                      Avbytare ({pastBench.length})
                    </span>
                    <span className="font-semibold text-slate-300 tabular-nums">
                      Bänkpoäng: {pastBenchPoints} p
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5">
                    {pastBench.map(({ player, pick }) => {
                      const team = teamById.get(player.teamId);
                      const pts = pick.eventStats?.totalPoints ?? player.eventPoints;
                      const played = pick.eventStats?.played ?? player.eventPoints > 0;
                      const isSelected = selectedPastPlayerId === player.id;
                      const wasSubbedOut = subbedOutIds.has(player.id);
                      return (
                        <button
                          key={player.id}
                          type="button"
                          onClick={() => setSelectedPastPlayerId(isSelected ? null : player.id)}
                          className={`relative flex flex-col items-center rounded-xl border p-1.5 sm:p-2 text-center transition-colors ${
                            isSelected
                              ? 'border-amber-400 bg-slate-900'
                              : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                          }`}
                        >
                          {wasSubbedOut && (
                            <span
                              title="Utbytt automatiskt"
                              className="absolute -top-1.5 -right-1 flex h-4 px-1 items-center justify-center rounded-full bg-rose-500/90 text-[8px] font-black text-white shadow"
                            >
                              UT
                            </span>
                          )}
                          <span className="text-[9px] font-bold text-slate-400">
                            {POSITION_SHORT[player.position]} • {team?.shortName}
                          </span>
                          <span className="w-full truncate text-[11px] sm:text-xs font-semibold text-slate-200 mt-0.5">
                            {player.webName}
                          </span>
                          <span
                            className={`mt-1 inline-flex rounded-md border px-2 py-0.5 text-xs font-bold tabular-nums ${pointsBadgeClass(pts, played)}`}
                          >
                            {pts} p
                          </span>
                          <div className="mt-1 min-h-[14px]">{renderEventStatPills(pick)}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <p className="text-[11px] text-slate-500 text-center">
                Tryck på valfri spelare på planen eller bänken för full poängfördelning.
              </p>
            </>
          )}
        </div>
      )}

      {/* ==================== MODE 2: PLAN NEXT ROUND (CHIPS, CAPTAINS & LINEUP) ==================== */}
      {mode === 'plan' && canPlanNextRound && (
        <div className="p-3 sm:p-4 space-y-4">
          {/* Chip Selector for Next Gameweek */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                Välj chip inför Omgång {nextEvent}
              </span>
              <span className="text-[11px] text-slate-400">
                {PLAN_OPTIONS.find((o) => o.id === plan.chip)?.desc}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {PLAN_OPTIONS.map((opt) => {
                const usedEvents = opt.id !== 'none' ? usedChipsByCode.get(opt.id) : undefined;
                // Wildcard (Frikort) has 2 per season, other chips 1
                const maxUses = opt.id === 'wildcard' ? 2 : 1;
                const exhausted = Boolean(usedEvents && usedEvents.length >= maxUses);
                const active = plan.chip === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={exhausted}
                    onClick={() =>
                      updatePlan((prev) => ({
                        ...prev,
                        chip: opt.id,
                        secondCaptainId:
                          opt.id === '2capt'
                            ? prev.secondCaptainId ?? prev.viceCaptainId
                            : null,
                      }))
                    }
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : exhausted
                          ? 'border-slate-800 bg-slate-950/60 text-slate-600 cursor-not-allowed line-through'
                          : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600 hover:text-white'
                    }`}
                  >
                    {opt.label}
                    {exhausted && usedEvents ? ` (Omg ${usedEvents.join(',')})` : ''}
                  </button>
                );
              })}
            </div>
          </div>

          {plannedLineup.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700 p-8 text-center text-sm text-slate-400">
              Lägg till spelare i din trupp nedan för att planera din elva inför Omgång {nextEvent}.
            </div>
          ) : (
            <>
              {/* Interactive Planning Pitch */}
              <div className="relative rounded-2xl border border-emerald-500/30 bg-gradient-to-b from-emerald-950/80 via-[#0d2d22] to-emerald-950/85 p-2.5 sm:p-4 space-y-3 sm:space-y-4 overflow-hidden">
                <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-emerald-400/15" />
                <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-24 w-24 rounded-full border border-emerald-400/15" />

                {([1, 2, 3, 4] as PositionId[]).map((pos) => {
                  const row = planStarters.filter((x) => x.player.position === pos);
                  if (row.length === 0) return null;
                  return (
                    <div
                      key={pos}
                      className="relative z-10 flex items-stretch justify-center gap-1.5 sm:gap-3 flex-wrap"
                    >
                      {row.map(({ player }) => {
                        const team = teamById.get(player.teamId);
                        const nextFix = nextRoundFixtureByTeam.get(player.teamId);
                        const isCap = plan.captainId === player.id;
                        const isCap2 = plan.chip === '2capt' && plan.secondCaptainId === player.id;
                        const isVc = !isCap2 && plan.viceCaptainId === player.id;
                        const isSelected = selectedPlanPlayerId === player.id;
                        const isBusBoosted = plan.chip === 'pdbus' && (pos === 1 || pos === 2);

                        return (
                          <button
                            key={player.id}
                            type="button"
                            onClick={() =>
                              setSelectedPlanPlayerId(isSelected ? null : player.id)
                            }
                            className={`relative flex flex-col items-center justify-between rounded-xl border p-1.5 sm:p-2 w-[82px] sm:w-[120px] text-center transition-all ${
                              isSelected
                                ? 'border-amber-400 bg-slate-900 shadow-lg shadow-amber-500/20 scale-[1.03]'
                                : isBusBoosted
                                  ? 'border-sky-400/60 bg-slate-950/85'
                                  : 'border-emerald-500/25 bg-slate-950/85 hover:border-emerald-400/60'
                            }`}
                          >
                            {(isCap || isCap2) && (
                              <span
                                title={isCap2 ? '2:a Kapten (×2)' : 'Kapten (×2)'}
                                className="absolute -top-1.5 -right-1.5 flex h-5 px-1 items-center justify-center rounded-full bg-amber-400 text-[10px] font-black text-slate-950 shadow"
                              >
                                {isCap2 ? 'C2' : 'C'}
                              </span>
                            )}
                            {isVc && (
                              <span
                                title="Vicekapten"
                                className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-slate-300 text-[9px] font-black text-slate-950 shadow"
                              >
                                VC
                              </span>
                            )}

                            <div className="flex items-center gap-1 text-[9px] sm:text-[10px] font-bold text-emerald-300/80">
                              <span>{team?.shortName}</span>
                              {player.status !== 'a' && (
                                <span className="h-2 w-2 rounded-full bg-rose-400" title={player.news} />
                              )}
                            </div>

                            <span className="w-full truncate text-[11px] sm:text-xs font-bold text-white mt-0.5">
                              {player.webName}
                            </span>

                            {nextFix ? (
                              <span
                                className={`mt-1 w-full rounded-md border px-1 py-0.5 text-[10px] font-bold leading-tight ${getDifficultyBadgeClass(nextFix.difficulty)}`}
                              >
                                {nextFix.opponentShort} ({nextFix.isHome ? 'H' : 'B'})
                              </span>
                            ) : (
                              <span className="mt-1 text-[10px] text-slate-500">Blank</span>
                            )}

                            <span className="mt-1 text-[10px] text-slate-300 tabular-nums">
                              Form {formatNumber(player.form, 1)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>

              {/* Action Bar for Selected Player in Planner */}
              {selectedPlanEntry && (
                <div className="rounded-xl border border-amber-500/40 bg-slate-950/90 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-white">
                        {selectedPlanEntry.player.webName}
                      </span>
                      <span className="text-xs text-slate-400">
                        {teamById.get(selectedPlanEntry.player.teamId)?.shortName} •{' '}
                        {formatPrice(selectedPlanEntry.player.nowCost)}
                      </span>
                      <PlayerStatusBadge player={selectedPlanEntry.player} />
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPlanPlayerId(null)}
                      aria-label="Stäng spelarval"
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {selectedPlanEntry.entry.role === 'starter' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            updatePlan((prev) => ({
                              ...prev,
                              captainId: selectedPlanEntry.player.id,
                              viceCaptainId:
                                prev.viceCaptainId === selectedPlanEntry.player.id
                                  ? prev.captainId
                                  : prev.viceCaptainId,
                              secondCaptainId:
                                prev.secondCaptainId === selectedPlanEntry.player.id
                                  ? prev.captainId
                                  : prev.secondCaptainId,
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                            plan.captainId === selectedPlanEntry.player.id
                              ? 'bg-amber-400 text-slate-950'
                              : 'border border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                          }`}
                        >
                          <Crown className="h-3.5 w-3.5" />
                          <span>Kapten (C)</span>
                        </button>

                        {plan.chip === '2capt' ? (
                          <button
                            type="button"
                            onClick={() =>
                              updatePlan((prev) => ({
                                ...prev,
                                secondCaptainId: selectedPlanEntry.player.id,
                                captainId:
                                  prev.captainId === selectedPlanEntry.player.id
                                    ? prev.secondCaptainId
                                    : prev.captainId,
                              }))
                            }
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                              plan.secondCaptainId === selectedPlanEntry.player.id
                                ? 'bg-amber-400 text-slate-950'
                                : 'border border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                            }`}
                          >
                            <Crown className="h-3.5 w-3.5" />
                            <span>2:a Kapten (C2)</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              updatePlan((prev) => ({
                                ...prev,
                                viceCaptainId: selectedPlanEntry.player.id,
                                captainId:
                                  prev.captainId === selectedPlanEntry.player.id
                                    ? prev.viceCaptainId
                                    : prev.captainId,
                              }))
                            }
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                              plan.viceCaptainId === selectedPlanEntry.player.id
                                ? 'bg-slate-200 text-slate-950'
                                : 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                            }`}
                          >
                            <Shield className="h-3.5 w-3.5" />
                            <span>Vicekapten (VC)</span>
                          </button>
                        )}
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        onToggleBench(selectedPlanEntry.player.id);
                        setSelectedPlanPlayerId(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
                    >
                      <ArrowDownUp className="h-3.5 w-3.5" />
                      <span>
                        {selectedPlanEntry.entry.role === 'starter'
                          ? 'Flytta till bänk'
                          : 'Sätt in i startelvan'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Planned Bench Row */}
              {planBench.length > 0 && (
                <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold uppercase tracking-wider text-slate-400">
                      Bänk inför Omg {nextEvent} ({planBench.length})
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Tryck på spelare för att byta in
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5">
                    {planBench.map(({ player }) => {
                      const team = teamById.get(player.teamId);
                      const nextFix = nextRoundFixtureByTeam.get(player.teamId);
                      const isSelected = selectedPlanPlayerId === player.id;
                      return (
                        <button
                          key={player.id}
                          type="button"
                          onClick={() => setSelectedPlanPlayerId(isSelected ? null : player.id)}
                          className={`flex flex-col items-center rounded-xl border p-1.5 sm:p-2 text-center transition-colors ${
                            isSelected
                              ? 'border-amber-400 bg-slate-900'
                              : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                          }`}
                        >
                          <span className="text-[9px] font-bold text-slate-400">
                            {POSITION_SHORT[player.position]} • {team?.shortName}
                          </span>
                          <span className="w-full truncate text-[11px] sm:text-xs font-semibold text-slate-200 mt-0.5">
                            {player.webName}
                          </span>
                          {nextFix && (
                            <span
                              className={`mt-1 w-full rounded border px-1 py-0.5 text-[9px] font-bold ${getDifficultyBadgeClass(nextFix.difficulty)}`}
                            >
                              {nextFix.opponentShort} ({nextFix.isHome ? 'H' : 'B'})
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-center gap-1.5 text-[11px] text-emerald-400/80">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Planen för Omgång {nextEvent} sparas automatiskt i webbläsaren.</span>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
