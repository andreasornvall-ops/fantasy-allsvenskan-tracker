import { useEffect, useMemo, useState } from 'react';
import { Building2, CalendarDays, CalendarPlus, Info, Repeat, Search, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import type { Fixture, GameweekEvent, Player, Team, TeamFixtureCell } from '../types';
import {
  buildSeasonFixturesMatrix,
  formatNumber,
  getDifficultyBadgeClass,
  getDifficultyLabel,
} from '../utils/format';
import { downloadDeadlinesIcs } from '../utils/icsExport';
import { ChipCalendarPanel, TeamStatsPanel } from '../components/TeamStatsAndChipsPanel';

interface Props {
  seasonId?: string;
  teams: Team[];
  fixtures: Fixture[];
  players: Player[];
  events?: GameweekEvent[];
  nextEvent: number | null;
  trackedIds: Set<number>;
}

type SortMode = 'easiest' | 'hardest' | 'alpha';
type FdrMode = 'combined' | 'form' | 'season';

export function FixturesView({
  seasonId = 'allsvenskan',
  teams,
  fixtures,
  players,
  events = [],
  nextEvent,
  trackedIds,
}: Props) {
  const { allEvents, firstUnfinishedEvent, allFinished, byTeam } = useMemo(
    () => buildSeasonFixturesMatrix(teams, fixtures, nextEvent),
    [teams, fixtures, nextEvent],
  );

  const minEvent = allEvents[0] ?? 1;
  const maxEvent = allEvents[allEvents.length - 1] ?? 1;

  const defaultWindow = useMemo(() => {
    if (allEvents.length === 0) return { from: 1, to: 1 };
    if (allFinished) {
      const slice = allEvents.slice(-5);
      return { from: slice[0], to: slice[slice.length - 1] };
    }
    const start = firstUnfinishedEvent ?? allEvents[0];
    const slice = allEvents.filter((e) => e >= start).slice(0, 5);
    return { from: slice[0] ?? minEvent, to: slice[slice.length - 1] ?? maxEvent };
  }, [allEvents, allFinished, firstUnfinishedEvent, minEvent, maxEvent]);

  const [fromEvent, setFromEvent] = useState<number>(defaultWindow.from);
  const [toEvent, setToEvent] = useState<number>(defaultWindow.to);
  const [fdrMode, setFdrMode] = useState<FdrMode>('combined');
  const [sortMode, setSortMode] = useState<SortMode>('easiest');
  const [onlyTrackedTeams, setOnlyTrackedTeams] = useState(false);
  const [teamSearch, setTeamSearch] = useState('');
  const [showFdrInfo, setShowFdrInfo] = useState(false);
  const [viewMode, setViewMode] = useState<'matrix' | 'rotation' | 'teamstats' | 'chips'>('matrix');

  useEffect(() => {
    setFromEvent(defaultWindow.from);
    setToEvent(defaultWindow.to);
  }, [defaultWindow.from, defaultWindow.to]);

  const getCellDifficulty = (m: TeamFixtureCell): number => {
    if (fdrMode === 'form') return m.difficultyForm;
    if (fdrMode === 'season') return m.difficultySeason;
    return m.difficulty;
  };

  const applyPreset = (kind: 3 | 5 | 8 | 'all') => {
    if (allEvents.length === 0) return;
    if (kind === 'all') {
      setFromEvent(minEvent);
      setToEvent(maxEvent);
      return;
    }
    if (allFinished) {
      const slice = allEvents.slice(-kind);
      setFromEvent(slice[0]);
      setToEvent(slice[slice.length - 1]);
      return;
    }
    const start = firstUnfinishedEvent ?? minEvent;
    const slice = allEvents.filter((e) => e >= start).slice(0, kind);
    if (slice.length > 0) {
      setFromEvent(slice[0]);
      setToEvent(slice[slice.length - 1]);
    }
  };

  const handleFromChange = (nextFrom: number) => {
    setFromEvent(nextFrom);
    if (nextFrom > toEvent) {
      setToEvent(nextFrom);
    }
  };

  const handleToChange = (nextTo: number) => {
    setToEvent(nextTo);
    if (nextTo < fromEvent) {
      setFromEvent(nextTo);
    }
  };

  const selectedEvents = useMemo(
    () => allEvents.filter((e) => e >= fromEvent && e <= toEvent),
    [allEvents, fromEvent, toEvent],
  );

  const trackedTeamCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const p of players) {
      if (trackedIds.has(p.id)) {
        counts.set(p.teamId, (counts.get(p.teamId) ?? 0) + 1);
      }
    }
    return counts;
  }, [players, trackedIds]);

  const activeTeamIds = useMemo(() => {
    const ids = new Set<number>();
    for (const f of fixtures) {
      ids.add(f.teamH);
      ids.add(f.teamA);
    }
    return ids;
  }, [fixtures]);

  const rows = useMemo(() => {
    const eventSet = new Set(selectedEvents);
    const q = teamSearch.trim().toLowerCase();

    return teams
      .filter((team) => activeTeamIds.size === 0 || activeTeamIds.has(team.id))
      .filter((team) => {
        if (!q) return true;
        return (
          team.name.toLowerCase().includes(q) || team.shortName.toLowerCase().includes(q)
        );
      })
      .map((team) => {
        const list = (byTeam.get(team.id) ?? []).filter((c) => eventSet.has(c.event));
        const avg =
          list.length > 0
            ? list.reduce((s, f) => s + getCellDifficulty(f), 0) / list.length
            : 3;
        const trackedCount = trackedTeamCounts.get(team.id) ?? 0;
        return { team, list, avg, trackedCount };
      })
      .filter((r) => !onlyTrackedTeams || r.trackedCount > 0)
      .sort((a, b) => {
        if (sortMode === 'alpha') {
          return a.team.name.localeCompare(b.team.name, 'sv');
        }
        if (sortMode === 'hardest') {
          return b.avg - a.avg || a.team.name.localeCompare(b.team.name, 'sv');
        }
        return a.avg - b.avg || a.team.name.localeCompare(b.team.name, 'sv');
      });
  }, [
    teams,
    activeTeamIds,
    byTeam,
    selectedEvents,
    onlyTrackedTeams,
    trackedTeamCounts,
    sortMode,
    teamSearch,
    fdrMode,
  ]);

  // DGW / BGW radar across selected events
  const dgwBgwSummary = useMemo(() => {
    const dgws: { teamShort: string; event: number; count: number }[] = [];
    const bgws: { teamShort: string; event: number }[] = [];
    for (const team of teams) {
      if (activeTeamIds.size > 0 && !activeTeamIds.has(team.id)) continue;
      const list = byTeam.get(team.id) ?? [];
      for (const ev of selectedEvents) {
        const count = list.filter((c) => c.event === ev).length;
        if (count >= 2) dgws.push({ teamShort: team.shortName, event: ev, count });
        else if (count === 0) bgws.push({ teamShort: team.shortName, event: ev });
      }
    }
    return { dgws, bgws };
  }, [teams, activeTeamIds, byTeam, selectedEvents]);

  // Rotation Pairs: best two-team combos (only computed when rotation view is active)
  const rotationPairs = useMemo(() => {
    if (viewMode !== 'rotation') return [];
    const active = teams.filter((t) => activeTeamIds.size === 0 || activeTeamIds.has(t.id));
    if (active.length < 2 || selectedEvents.length === 0) return [];
    const pairs: {
      teamA: Team;
      teamB: Team;
      avgBest: number;
      easyCount: number;
      picks: { event: number; teamShort: string; cell: TeamFixtureCell | null; diff: number }[];
    }[] = [];

    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const a = active[i];
        const b = active[j];
        const listA = byTeam.get(a.id) ?? [];
        const listB = byTeam.get(b.id) ?? [];
        let sum = 0;
        let easyCount = 0;
        const picks: { event: number; teamShort: string; cell: TeamFixtureCell | null; diff: number }[] = [];

        for (const ev of selectedEvents) {
          const cellA = listA.find((c) => c.event === ev) ?? null;
          const cellB = listB.find((c) => c.event === ev) ?? null;
          const diffA = cellA ? getCellDifficulty(cellA) : 5;
          const diffB = cellB ? getCellDifficulty(cellB) : 5;
          const chooseA = diffA <= diffB;
          const chosenCell = chooseA ? cellA : cellB;
          const chosenDiff = chooseA ? diffA : diffB;
          sum += chosenDiff;
          if (chosenDiff <= 2) easyCount++;
          picks.push({
            event: ev,
            teamShort: chooseA ? a.shortName : b.shortName,
            cell: chosenCell,
            diff: chosenDiff,
          });
        }
        pairs.push({
          teamA: a,
          teamB: b,
          avgBest: sum / selectedEvents.length,
          easyCount,
          picks,
        });
      }
    }

    return pairs
      .sort((x, y) => x.avgBest - y.avgBest || y.easyCount - x.easyCount)
      .slice(0, 10);
  }, [viewMode, teams, activeTeamIds, byTeam, selectedEvents, fdrMode]);

  const isPresetActive = (kind: 3 | 5 | 8 | 'all'): boolean => {
    if (allEvents.length === 0) return false;
    if (kind === 'all') return fromEvent === minEvent && toEvent === maxEvent;
    const expected = allFinished
      ? allEvents.slice(-kind)
      : allEvents.filter((e) => e >= (firstUnfinishedEvent ?? minEvent)).slice(0, kind);
    return (
      expected.length > 0 &&
      fromEvent === expected[0] &&
      toEvent === expected[expected.length - 1]
    );
  };

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {/* Controls & Range Filter */}
      <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center justify-between lg:justify-start gap-2">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-amber-400 shrink-0" />
              <p className="text-xs sm:text-sm font-medium text-slate-200">
                Visar{' '}
                <strong className="text-white">
                  Omg {fromEvent}–{toEvent}
                </strong>{' '}
                ({selectedEvents.length} omg)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowFdrInfo((v) => !v)}
              title="Hur beräknas svårighetsgraden (FDR)?"
              aria-label="Hur beräknas svårighetsgraden?"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-slate-400 hover:text-white"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
            {events.some((e) => Boolean(e.deadlineTime)) && (
              <button
                type="button"
                onClick={() => downloadDeadlinesIcs(events, seasonId)}
                title="Exportera alla omgångsdeadlines till din kalender (.ics)"
                className="inline-flex items-center gap-1 rounded-lg border border-[#244075] bg-[#0a1730] px-2 py-1 text-[11px] font-bold text-blue-200 hover:border-amber-400/50 hover:text-amber-300 transition-colors"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                <span>.ics</span>
              </button>
            )}
          </div>

          {/* Quick Range Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                [3, allFinished ? 'Senaste 3' : 'Kommande 3'],
                [5, allFinished ? 'Senaste 5' : 'Kommande 5'],
                ...(allEvents.length > 5
                  ? ([[8, allFinished ? 'Senaste 8' : 'Kommande 8']] as const)
                  : []),
                ['all', `Hela (${minEvent}–${maxEvent})`],
              ] as const
            ).map(([preset, label]) => (
              <button
                key={String(preset)}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`rounded-xl px-2.5 sm:px-3 py-1.5 text-xs font-bold transition-colors ${
                  isPresetActive(preset)
                    ? 'bg-amber-400 text-slate-950'
                    : 'border border-[#244075] bg-[#0a1730] text-slate-200 hover:border-blue-400/50 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* FDR Mode Switcher (Kombinerad / Aktuell form / Hel säsong) */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-t border-slate-800/80 pt-2.5">
          <div className="grid grid-cols-3 sm:inline-flex gap-1 rounded-xl border border-slate-800 bg-slate-950 p-0.5 text-[11px] sm:text-xs">
            {(
              [
                ['combined', 'Kombinerad'],
                ['form', 'Form (sen. 5)'],
                ['season', 'Hel säsong'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setFdrMode(val)}
                className={`rounded-lg px-2.5 py-1.5 font-semibold transition-colors ${
                  fdrMode === val
                    ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Exact Gameweek From/To Range */}
            <div className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs">
              <span className="text-slate-400">Från:</span>
              <select
                aria-label="Från omgång"
                value={fromEvent}
                onChange={(e) => handleFromChange(Number(e.target.value))}
                className="bg-transparent font-bold text-white focus:outline-none cursor-pointer"
              >
                {allEvents.map((ev) => (
                  <option key={ev} value={ev} className="bg-slate-900">
                    O{ev}
                  </option>
                ))}
              </select>
              <span className="text-slate-500">→</span>
              <select
                aria-label="Till omgång"
                value={toEvent}
                onChange={(e) => handleToChange(Number(e.target.value))}
                className="bg-transparent font-bold text-white focus:outline-none cursor-pointer"
              >
                {allEvents.map((ev) => (
                  <option key={ev} value={ev} className="bg-slate-900">
                    O{ev}
                  </option>
                ))}
              </select>
            </div>

            <select
              aria-label="Sortering"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="rounded-xl border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              <option value="easiest">Lättast först</option>
              <option value="hardest">Svårast först</option>
              <option value="alpha">A–Ö</option>
            </select>
          </div>
        </div>

        {/* Team Search & My Teams */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[140px] max-w-[240px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={teamSearch}
              onChange={(e) => setTeamSearch(e.target.value)}
              placeholder="Filtrera lag..."
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900 pl-8 pr-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {trackedTeamCounts.size > 0 && (
            <button
              type="button"
              onClick={() => setOnlyTrackedTeams((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                onlyTrackedTeams
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Mina lag ({trackedTeamCounts.size})</span>
            </button>
          )}

          <div className="ml-auto grid grid-cols-4 sm:inline-flex gap-0.5 rounded-xl border border-[#244075] bg-[#060f21] p-0.5 text-[11px] sm:text-xs">
            {(
              [
                ['matrix', 'Schema', null],
                ['rotation', 'Rotation', Repeat],
                ['teamstats', 'Lagstats', Building2],
                ['chips', 'Chips', Sparkles],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 sm:px-2.5 py-1 font-bold transition-colors ${
                  viewMode === id ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                {Icon && <Icon className="h-3 w-3 shrink-0 hidden sm:inline" />}
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* DGW / BGW Radar */}
        {(dgwBgwSummary.dgws.length > 0 || dgwBgwSummary.bgws.length > 0) && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-[11px]">
            <Zap className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            {dgwBgwSummary.dgws.length > 0 && (
              <span className="text-amber-200">
                <strong>Dubbelomgång (DGW):</strong>{' '}
                {dgwBgwSummary.dgws.slice(0, 6).map((d) => `${d.teamShort} O${d.event}`).join(', ')}
                {dgwBgwSummary.dgws.length > 6 ? ` +${dgwBgwSummary.dgws.length - 6}` : ''}
              </span>
            )}
            {dgwBgwSummary.bgws.length > 0 && (
              <span className="text-rose-200">
                <strong>Blank (BGW):</strong>{' '}
                {dgwBgwSummary.bgws.slice(0, 6).map((b) => `${b.teamShort} O${b.event}`).join(', ')}
                {dgwBgwSummary.bgws.length > 6 ? ` +${dgwBgwSummary.bgws.length - 6}` : ''}
              </span>
            )}
          </div>
        )}

        {/* Collapsible FDR Formula Info */}
        {showFdrInfo && (
          <div className="rounded-xl border border-slate-700/80 bg-slate-950/80 p-3 text-xs text-slate-300 space-y-1.5">
            <h4 className="font-bold text-white">Dynamisk svårighetsgrad (FDR 1–5)</h4>
            <p className="text-slate-400">
              Eftersom Fantasy Allsvenskans API inte levererar egen FDR beräknar vi lagens styrka
              automatiskt i tre lägen:
            </p>
            <ul className="list-disc pl-5 space-y-0.5 text-slate-400">
              <li>
                <strong>Kombinerad (standard):</strong> Viktar <em>historisk styrka</em> (föregående
                säsong – viktig i säsongsstarten Omg 1–8), <em>aktuell säsongstabell</em> (med
                separat hemma-/bortastyrka) samt <em>aktuell form (senaste 5 matcherna)</em>.
              </li>
              <li>
                <strong>Form (sen. 5):</strong> Baseras enbart på lagens poäng &amp; målskillnad
                senaste 5 matcherna.
              </li>
              <li>
                <strong>Hel säsong:</strong> Baseras på lagens totala säsongsresultat uppdelat på
                hemma- och bortaplan.
              </li>
            </ul>
          </div>
        )}

        {/* Difficulty Legend */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[11px] text-slate-400">
          <span>FDR:</span>
          {[1, 2, 3, 4, 5].map((d) => (
            <span
              key={d}
              title={getDifficultyLabel(d)}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${getDifficultyBadgeClass(d)}`}
            >
              <span>{d}</span>
              <span className="hidden sm:inline">– {getDifficultyLabel(d)}</span>
            </span>
          ))}
          <span className="ml-auto text-[10px] sm:text-[11px]">
            <strong className="text-slate-200">(H)</strong> Hemma •{' '}
            <strong className="text-slate-200">(B)</strong> Borta
          </span>
        </div>
      </div>

      {/* Club Stats View */}
      {viewMode === 'teamstats' ? (
        <TeamStatsPanel teams={teams} fixtures={fixtures} />
      ) : viewMode === 'chips' ? (
        <ChipCalendarPanel teams={teams} fixtures={fixtures} allEvents={allEvents} />
      ) : viewMode === 'rotation' ? (
        <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] overflow-hidden">
          <div className="border-b border-[#1b325c] px-4 py-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Repeat className="h-4 w-4 text-amber-400" />
              Bästa rotationspar (Omg {fromEvent}–{toEvent})
            </h3>
            <p className="text-xs text-slate-400">
              Två lag vars matcher kompletterar varandra bäst – perfekt för billiga målvakter och
              4,5–5,0 Mkr-backar.
            </p>
          </div>
          <div className="divide-y divide-[#1b325c]/70">
            {rotationPairs.map((pair, idx) => (
              <div key={`${pair.teamA.id}-${pair.teamB.id}`} className="p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-extrabold text-white">
                    <span className="text-amber-400 tabular-nums">#{idx + 1}</span>
                    <span>
                      {pair.teamA.shortName} + {pair.teamB.shortName}
                    </span>
                    <span className="hidden sm:inline font-normal text-slate-400">
                      ({pair.teamA.name} / {pair.teamB.name})
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span className="rounded-lg bg-emerald-500/20 px-2 py-0.5 font-bold text-emerald-300">
                      Snitt FDR {formatNumber(pair.avgBest, 2)}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {pair.easyCount}/{selectedEvents.length} gröna
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {pair.picks.slice(0, 10).map((pk) => (
                    <span
                      key={pk.event}
                      className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold ${getDifficultyBadgeClass(pk.diff)}`}
                    >
                      O{pk.event}: {pk.teamShort} → {pk.cell ? `${pk.cell.opponentShort}(${pk.cell.isHome ? 'H' : 'B'})` : 'BLANK'}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
      /* Fixture Matrix */
      <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] overflow-hidden">
        {selectedEvents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            Inget spelschema tillgängligt för valt omgångsintervall.
          </div>
        ) : (
          <div
            className="overflow-x-auto overscroll-x-contain"
            style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x pan-y' }}
          >
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1b325c] bg-[#0a1730] text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-blue-200/70">
                  <th className="sticky left-0 z-20 bg-[#0a1730] px-2.5 sm:px-3.5 py-2.5 sm:py-3 min-w-[74px] sm:min-w-[150px] shadow-[3px_0_8px_rgba(0,0,0,0.4)]">
                    Lag
                  </th>
                  <th className="px-1.5 sm:px-2.5 py-2.5 sm:py-3 text-center whitespace-nowrap">
                    Snitt ({selectedEvents.length})
                  </th>
                  {selectedEvents.map((ev) => (
                    <th
                      key={ev}
                      className="px-1 sm:px-1.5 py-2.5 sm:py-3 text-center min-w-[58px] sm:min-w-[78px] text-slate-200"
                    >
                      O{ev}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1b325c]/70">
                {rows.map(({ team, list, avg, trackedCount }) => (
                  <tr key={team.id} className="hover:bg-[#152d59] transition-colors">
                    <td className="sticky left-0 z-10 bg-[#0e1f40] px-2.5 sm:px-3.5 py-2 sm:py-2.5 shadow-[3px_0_8px_rgba(0,0,0,0.35)]">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="min-w-0">
                          <div className="font-bold text-xs sm:text-sm text-white truncate sm:hidden">
                            {team.shortName}
                          </div>
                          <div className="hidden sm:block font-semibold text-sm text-white truncate">
                            {team.name}
                          </div>
                          {team.recentForm && team.recentForm.length > 0 ? (
                            <div
                              className="mt-0.5 flex items-center gap-0.5"
                              title={`Form senaste 5: ${team.recentForm.join('-')}`}
                            >
                              {team.recentForm.map((res, idx) => (
                                <span
                                  key={idx}
                                  className={`h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full ${
                                    res === 'V'
                                      ? 'bg-emerald-400'
                                      : res === 'O'
                                        ? 'bg-slate-400'
                                        : 'bg-rose-400'
                                  }`}
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="hidden sm:block text-[11px] text-slate-400">
                              {team.shortName}
                            </div>
                          )}
                        </div>
                        {trackedCount > 0 && (
                          <span
                            title={`${trackedCount} spelare i din trupp/bevakning`}
                            className="shrink-0 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300"
                          >
                            {trackedCount}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-1.5 sm:px-2.5 py-2 text-center">
                      <span
                        className={`inline-block rounded-lg px-1.5 sm:px-2 py-1 text-[11px] sm:text-xs font-bold tabular-nums ${
                          avg <= 2.3
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : avg <= 3.1
                              ? 'bg-slate-800 text-slate-200'
                              : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {formatNumber(avg, 2)}
                      </span>
                    </td>

                    {selectedEvents.map((ev) => {
                      const cellMatches = list.filter((f) => f.event === ev);
                      return (
                        <td key={ev} className="px-0.5 sm:px-1 py-1.5 sm:py-2 text-center">
                          {cellMatches.length === 0 ? (
                            <span
                              title="Blankomgång (0 matcher)"
                              className="inline-block w-full rounded-lg border border-dashed border-rose-500/40 bg-rose-500/10 py-1.5 text-[9px] font-bold text-rose-300"
                            >
                              BLANK
                            </span>
                          ) : (
                            <div className="relative flex flex-col gap-1">
                              {cellMatches.length >= 2 && (
                                <span className="mx-auto rounded bg-amber-400 px-1 py-0.2 text-[8px] font-black text-slate-950 leading-tight">
                                  DGW ×{cellMatches.length}
                                </span>
                              )}
                              {cellMatches.map((m) => {
                                const diff = getCellDifficulty(m);
                                const hasScore =
                                  m.finished && m.goalsFor !== null && m.goalsAgainst !== null;
                                const outcome = hasScore
                                  ? (m.goalsFor as number) > (m.goalsAgainst as number)
                                    ? 'V'
                                    : (m.goalsFor as number) < (m.goalsAgainst as number)
                                      ? 'F'
                                      : 'O'
                                  : null;
                                return (
                                  <div
                                    key={m.fixtureId}
                                    title={`${m.opponentName} (${m.isHome ? 'Hemma' : 'Borta'}) – FDR ${diff} (${getDifficultyLabel(diff)})${hasScore ? ` • Resultat: ${m.goalsFor}–${m.goalsAgainst} (${outcome})` : ''}`}
                                    className={`rounded-lg border px-1 sm:px-1.5 py-1 text-[11px] sm:text-xs font-bold leading-tight ${getDifficultyBadgeClass(diff)}`}
                                  >
                                    <div className="whitespace-nowrap">
                                      <span>{m.opponentShort}</span>{' '}
                                      <span className="text-[9px] sm:text-[10px] font-semibold opacity-90">
                                        ({m.isHome ? 'H' : 'B'})
                                      </span>
                                    </div>
                                    {hasScore && (
                                      <div className="mt-0.5 text-[9px] sm:text-[10px] font-semibold opacity-90 tabular-nums">
                                        {m.goalsFor}–{m.goalsAgainst}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}
    </div>
  );
}
